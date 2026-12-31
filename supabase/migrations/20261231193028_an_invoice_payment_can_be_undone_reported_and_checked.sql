-- Tier 3. Owner, 2026-12-31: "FULLY BUILD, FIX AND ENHANCE ALL OF THESE". Follows 20261231170133.
--
-- 1. A wrong Mark As Paid can be undone or corrected, by the issuer only, with a reason. The first
--    entry is never changed: a correction is its own entry holding the difference, so every reader
--    that adds receipts up is right without being told. The screen for this was published on
--    December 4 with no function behind it; no reader ever returned can_correct.
-- 2. The billed side can say "I Sent This Payment". It tells the issuer and never changes a balance.
-- 3. A release-test identity never decides money in a real club, whatever role it is lent.
-- 4. An agent week with nothing in it is delivered with no alert, no push and no red count.
-- 5. Invoices and statements carry the week before; the union's board carries the closed week.
-- No stored receipt, balance or issued document is changed by this file.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF to_regclass('public.accounting_payment_reports') IS NOT NULL THEN RAISE EXCEPTION 'accounting_payment_reports already exists'; END IF;
 IF md5(pg_get_functiondef('public.fn_accounting_issuer_authority(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '2338f8418a439fec75c9b7932d3e0e06' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_accounting_issuer_authority'; END IF;
 IF md5(pg_get_functiondef('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure)) IS DISTINCT FROM '31a0f015f331b77486bf0a240f4de39d' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_accounting_record_received_payment'; END IF;
 IF md5(pg_get_functiondef('public.ca_union_set_statement_paid(uuid,boolean,numeric,text)'::regprocedure)) IS DISTINCT FROM '0ec82b595d14674c185eaf7451a61bdd' THEN RAISE EXCEPTION 'Unexpected predecessor: ca_union_set_statement_paid'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '733281c408bd168999faa267b1da23d7' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_invoice_row'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_receivables(uuid,uuid,timestamptz)'::regprocedure)) IS DISTINCT FROM '7dedbc34a8ffdae6e8516f69cd0b9479' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_receivables'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_workspace_receipts(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '4611f93e071270926e280cfe1541c671' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_workspace_receipts'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_paid_history(uuid,uuid,integer,timestamptz,text)'::regprocedure)) IS DISTINCT FROM 'd9e294d8033e3cedf54eabde70c2e5c5' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_paid_history'; END IF;
 IF md5(pg_get_functiondef('public.fn_union_balance_board(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '95e707dab7e2463fc67d93b88fde11e5' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_union_balance_board'; END IF;
 IF md5(pg_get_functiondef('public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz)'::regprocedure)) IS DISTINCT FROM '0d34a7c40c79e5e0707074d312a18f48' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_agent_weekly_statement_build'; END IF;
 IF md5(pg_get_functiondef('public.fn_deliver_agent_weekly_statements(timestamptz)'::regprocedure)) IS DISTINCT FROM '65bd84b085b2a03dcc64de381f386cd7' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_deliver_agent_weekly_statements'; END IF;
END $$;

CREATE FUNCTION smarter_private.test_identity_in_real_club(p_user uuid,p_club uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 -- Release testing borrows an admin seat in real clubs for minutes at a time. A
 -- test identity decides money only in a club another test identity owns.
 SELECT public.ca_is_reserved_certification_identity(p_user)
  AND NOT EXISTS(SELECT FROM public.clubs c WHERE c.id=p_club AND public.ca_is_reserved_certification_identity(c.owner_id))
$$;
REVOKE ALL ON FUNCTION smarter_private.test_identity_in_real_club(uuid,uuid) FROM PUBLIC,anon,authenticated;

ALTER TABLE public.accounting_received_payments
 ADD COLUMN corrects_operation_id uuid REFERENCES public.accounting_received_payments(operation_id),
 ADD COLUMN previous_amount numeric,
 ADD COLUMN corrected_amount numeric,
 ADD COLUMN reason text;
ALTER TABLE public.accounting_received_payments DROP CONSTRAINT accounting_received_payments_amount_check;
ALTER TABLE public.accounting_received_payments ADD CONSTRAINT accounting_received_payments_amount_check CHECK (
 amount::text NOT IN('NaN','Infinity','-Infinity') AND (
  (corrects_operation_id IS NULL AND amount>0 AND previous_amount IS NULL AND corrected_amount IS NULL AND reason IS NULL)
  OR (corrects_operation_id IS NOT NULL AND corrects_operation_id<>operation_id AND amount<>0 AND previous_amount>=0 AND corrected_amount>=0
   AND amount=corrected_amount-previous_amount AND length(btrim(reason)) BETWEEN 1 AND 256)));
CREATE INDEX accounting_received_payments_corrects_idx ON public.accounting_received_payments(corrects_operation_id) WHERE corrects_operation_id IS NOT NULL;

-- One row per payment, at what it is worth now, with its whole history. The sum
-- of this view and the sum of the table are always the same number.
CREATE VIEW smarter_private.invoice_receipts AS
 SELECT b.operation_id,b.invoice_id,b.actor_id,b.reference,b.received_at,b.amount AS original_amount,
  b.amount+coalesce((SELECT sum(c.amount) FROM public.accounting_received_payments c WHERE c.corrects_operation_id=b.operation_id),0) AS amount,
  coalesce((SELECT jsonb_agg(jsonb_build_object('operation_id',c.operation_id,'previous_amount',c.previous_amount,'corrected_amount',c.corrected_amount,
    'reason',c.reason,'corrected_at',c.received_at,'by_name',coalesce(nullif(btrim(p.display_name),''),p.username)) ORDER BY c.received_at,c.operation_id)
   FROM public.accounting_received_payments c LEFT JOIN public.profiles p ON p.id=c.actor_id WHERE c.corrects_operation_id=b.operation_id),'[]'::jsonb) AS corrections
 FROM public.accounting_received_payments b WHERE b.corrects_operation_id IS NULL;
REVOKE ALL ON smarter_private.invoice_receipts FROM PUBLIC,anon,authenticated;

CREATE TABLE public.accounting_payment_reports(
 operation_id uuid PRIMARY KEY,
 invoice_id uuid NOT NULL REFERENCES public.settlement_invoices(id),
 reporter_id uuid NOT NULL REFERENCES public.profiles(id),
 amount numeric NOT NULL CHECK(amount>0 AND amount=round(amount,2) AND amount::text NOT IN('NaN','Infinity')),
 note text CHECK(note IS NULL OR length(btrim(note)) BETWEEN 1 AND 256),
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 answered_at timestamptz, answered_by uuid REFERENCES public.profiles(id),
 CHECK((answered_at IS NULL)=(answered_by IS NULL)));
CREATE UNIQUE INDEX accounting_payment_reports_one_unanswered ON public.accounting_payment_reports(invoice_id) WHERE answered_at IS NULL;
CREATE INDEX accounting_payment_reports_invoice_idx ON public.accounting_payment_reports(invoice_id);
ALTER TABLE public.accounting_payment_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_payment_reports FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.accounting_payment_reports TO service_role;
COMMENT ON TABLE public.accounting_payment_reports IS 'What the billed side says it sent. It never changes a balance: only the issuer marks an invoice paid.';
CREATE VIEW smarter_private.open_payment_reports AS SELECT * FROM public.accounting_payment_reports WHERE answered_at IS NULL;
REVOKE ALL ON smarter_private.open_payment_reports FROM PUBLIC,anon,authenticated;
ALTER TABLE public.agent_weekly_statement_deliveries ALTER COLUMN notification_id DROP NOT NULL;

CREATE FUNCTION public.fn_accounting_payer_authority(p_user uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 -- Who was billed: the club on a week it owes the union, or the agent the club billed.
 SELECT p_user IS NOT NULL AND EXISTS(SELECT FROM public.settlement_invoices i WHERE i.id=p_invoice
  AND NOT smarter_private.test_identity_in_real_club(p_user,i.club_id) AND (
   (i.invoice_type='union_weekly_squareup' AND i.breakdown->>'direction'='club owes union' AND EXISTS(
     SELECT FROM public.club_members m WHERE m.club_id=i.club_id AND m.user_id=p_user AND m.is_active
      AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin')))
   OR EXISTS(SELECT FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
     WHERE ci.id=i.source_credit_invoice_id AND a.club_id=i.club_id AND a.user_id=p_user)))
$$;

CREATE FUNCTION smarter_private.tell_invoice_party(p_invoice uuid,p_from uuid,p_side text,p_kind text,p_title text,p_text text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE inv public.settlement_invoices%ROWTYPE; v_to uuid; v_scope uuid;
BEGIN
 SELECT * INTO STRICT inv FROM public.settlement_invoices WHERE id=p_invoice;
 IF p_side='issuer' THEN
  v_scope:=CASE WHEN inv.source_credit_invoice_id IS NOT NULL THEN inv.club_id ELSE (inv.breakdown->>'union_id')::uuid END;
  v_to:=CASE WHEN inv.source_credit_invoice_id IS NOT NULL THEN (SELECT c.owner_id FROM public.clubs c WHERE c.id=v_scope)
   ELSE (SELECT u.owner_id FROM public.unions u WHERE u.id=v_scope) END;
 ELSE
  v_scope:=inv.club_id;
  v_to:=CASE WHEN inv.source_credit_invoice_id IS NOT NULL THEN (SELECT a.user_id FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id WHERE ci.id=inv.source_credit_invoice_id)
   ELSE (SELECT c.owner_id FROM public.clubs c WHERE c.id=v_scope) END;
 END IF;
 IF v_to IS NULL OR v_to=p_from THEN RETURN; END IF;
 INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata)
 VALUES(v_to,p_kind,p_title,p_text,jsonb_build_object('invoice_id',inv.id,'invoice_number',inv.invoice_number,'club_id',v_scope),false,
  '/hub/messenger?clubId='||v_scope::text||'&folder=invoices',jsonb_build_object('invoice_id',inv.id,'invoice_number',inv.invoice_number));
END $$;
REVOKE ALL ON FUNCTION smarter_private.tell_invoice_party(uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fn_accounting_correct_received_payment(p_user uuid,p_invoice uuid,p_receipt uuid,p_operation uuid,
 p_expected_amount numeric,p_expected_remaining numeric,p_corrected_amount numeric,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE; prior public.accounting_received_payments%ROWTYPE;
 v_agent uuid; v_now numeric; v_row jsonb; v_owed numeric; v_paid numeric; v_remaining numeric; v_result jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_invoice IS NULL OR p_receipt IS NULL OR p_operation IS NULL OR p_operation=p_receipt OR p_expected_amount IS NULL OR p_expected_remaining IS NULL
 OR p_corrected_amount IS NULL OR p_corrected_amount::text IN('NaN','Infinity','-Infinity') OR p_corrected_amount<0
 OR p_corrected_amount<>round(p_corrected_amount,2) OR p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 256
 THEN RAISE EXCEPTION 'Invalid correction' USING ERRCODE='22023'; END IF;
 IF NOT public.fn_accounting_issuer_authority(p_user,p_invoice) THEN
  RAISE EXCEPTION 'Only the account that issued this invoice may correct its payments' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('received-payment:'||p_operation::text,0));
 -- Same lock order as recording a payment: agent, credit bill, document.
 SELECT ci.agent_id INTO v_agent FROM public.settlement_invoices i JOIN public.credit_invoices ci ON ci.id=i.source_credit_invoice_id WHERE i.id=p_invoice;
 IF v_agent IS NOT NULL THEN PERFORM 1 FROM public.agents a WHERE a.id=v_agent FOR UPDATE; END IF;
 SELECT ci.* INTO bill FROM public.credit_invoices ci JOIN public.settlement_invoices i ON i.source_credit_invoice_id=ci.id WHERE i.id=p_invoice FOR UPDATE OF ci;
 SELECT * INTO STRICT inv FROM public.settlement_invoices WHERE id=p_invoice FOR UPDATE;
 IF NOT public.fn_accounting_issuer_authority(p_user,p_invoice) THEN RAISE EXCEPTION 'Issuing authority changed' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM public.accounting_received_payments WHERE operation_id=p_operation;
 IF FOUND THEN
  IF prior.corrects_operation_id IS DISTINCT FROM p_receipt OR prior.invoice_id<>p_invoice OR prior.actor_id<>p_user
   OR prior.corrected_amount<>p_corrected_amount OR prior.reason<>btrim(p_reason) THEN RAISE EXCEPTION 'Correction operation conflict' USING ERRCODE='23505'; END IF;
  RETURN prior.result||jsonb_build_object('duplicate',true);
 END IF;
 IF inv.status IN('cancelled','disputed') OR inv.invoice_type='union_weekly_superseded' OR bill.status='void'
  OR EXISTS(SELECT FROM smarter_private.union_promo_statement_credits c WHERE c.invoice_id=inv.id)
 THEN RAISE EXCEPTION 'Payments on this invoice can no longer be corrected' USING ERRCODE='22023'; END IF;
 SELECT x.amount INTO v_now FROM smarter_private.invoice_receipts x WHERE x.operation_id=p_receipt AND x.invoice_id=p_invoice;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE='22023'; END IF;
 v_row:=public.fn_messenger_invoice_row(p_user,p_invoice);
 v_owed:=(v_row->>'owed')::numeric; v_paid:=(v_row->>'paid')::numeric; v_remaining:=(v_row->>'remaining')::numeric;
 IF v_owed IS NULL OR v_paid IS NULL OR v_remaining IS NULL THEN RAISE EXCEPTION 'Invoice is not payable' USING ERRCODE='22023'; END IF;
 IF v_now<>p_expected_amount OR v_remaining<>p_expected_remaining THEN RAISE EXCEPTION 'This payment changed. Reload before correcting it.' USING ERRCODE='PT409'; END IF;
 IF p_corrected_amount=v_now THEN RAISE EXCEPTION 'That is already the recorded amount' USING ERRCODE='22023'; END IF;
 v_paid:=v_paid+p_corrected_amount-v_now; v_remaining:=greatest(v_owed-v_paid,0);
 IF p_corrected_amount>v_now AND v_paid>v_owed THEN RAISE EXCEPTION 'Payment exceeds remaining balance' USING ERRCODE='22023'; END IF;
 IF v_paid<0 THEN RAISE EXCEPTION 'Invalid invoice balance' USING ERRCODE='23514'; END IF;
 v_result:=jsonb_build_object('success',true,'invoice_id',p_invoice,'receipt_id',p_receipt,'operation_id',p_operation,'amount',p_corrected_amount,
  'previous_amount',v_now,'paid_total',v_paid,'remaining',v_remaining,'status',CASE WHEN v_remaining=0 THEN 'paid' WHEN v_paid>0 THEN 'partial' ELSE 'unpaid' END,'chips_transferred',false);
 INSERT INTO public.accounting_received_payments(operation_id,invoice_id,actor_id,amount,reference,received_at,result,corrects_operation_id,previous_amount,corrected_amount,reason)
 VALUES(p_operation,p_invoice,p_user,p_corrected_amount-v_now,'Correction '||p_operation::text,now(),v_result,p_receipt,v_now,p_corrected_amount,btrim(p_reason));
 IF bill.id IS NOT NULL THEN
  UPDATE public.credit_invoices SET amount_paid=v_paid,amount_remaining=v_remaining,
   status=CASE WHEN v_remaining=0 THEN 'paid' WHEN v_paid>0 THEN 'partial' WHEN due_date<now() THEN 'overdue' ELSE 'pending' END,
   paid_at=CASE WHEN v_remaining=0 THEN coalesce(paid_at,now()) END WHERE id=bill.id;
 END IF;
 UPDATE public.settlement_invoices SET status=CASE WHEN v_remaining=0 THEN 'paid' ELSE 'generated' END,updated_at=now() WHERE id=p_invoice;
 PERFORM smarter_private.tell_invoice_party(p_invoice,p_user,'billed','invoice_payment_corrected','Payment Corrected On '||inv.invoice_number,
  to_char(v_now,'FM999,999,999,990.00')||' Chips Was Corrected To '||to_char(p_corrected_amount,'FM999,999,999,990.00')||'. '||to_char(v_remaining,'FM999,999,999,990.00')||' Chips Remaining.');
 RETURN v_result;
END $$;

CREATE FUNCTION public.fn_accounting_report_payment(p_user uuid,p_invoice uuid,p_operation uuid,p_amount numeric,p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE prior public.accounting_payment_reports%ROWTYPE; v_row jsonb; v_note text:=nullif(btrim(p_note),''); v_name text;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_invoice IS NULL OR p_operation IS NULL OR p_amount IS NULL OR p_amount::text IN('NaN','Infinity','-Infinity') OR p_amount<=0
 OR p_amount<>round(p_amount,2) OR length(v_note)>256 THEN RAISE EXCEPTION 'Invalid payment report' USING ERRCODE='22023'; END IF;
 IF NOT public.fn_accounting_payer_authority(p_user,p_invoice) THEN RAISE EXCEPTION 'Only the account that was billed may report a payment' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.settlement_invoices WHERE id=p_invoice FOR UPDATE;
 SELECT * INTO prior FROM public.accounting_payment_reports WHERE operation_id=p_operation;
 IF FOUND THEN
  IF prior.invoice_id<>p_invoice OR prior.reporter_id<>p_user OR prior.amount<>p_amount OR prior.note IS DISTINCT FROM v_note
  THEN RAISE EXCEPTION 'Payment report conflict' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('success',true,'operation_id',p_operation,'duplicate',true);
 END IF;
 v_row:=public.fn_messenger_invoice_row(p_user,p_invoice);
 IF v_row->>'status' IN('paid','cancelled','disputed') OR coalesce((v_row->>'remaining')::numeric,0)<=0 THEN RAISE EXCEPTION 'This invoice is no longer open' USING ERRCODE='PT409'; END IF;
 IF v_row->'payment_report'<>'null'::jsonb THEN RAISE EXCEPTION 'A payment was already reported on this invoice' USING ERRCODE='PT409'; END IF;
 IF p_amount>(v_row->>'remaining')::numeric THEN RAISE EXCEPTION 'That is more than the remaining balance' USING ERRCODE='22023'; END IF;
 INSERT INTO public.accounting_payment_reports(operation_id,invoice_id,reporter_id,amount,note) VALUES(p_operation,p_invoice,p_user,p_amount,v_note);
 SELECT coalesce(nullif(btrim(display_name),''),username) INTO v_name FROM public.profiles WHERE id=p_user;
 PERFORM smarter_private.tell_invoice_party(p_invoice,p_user,'issuer','invoice_payment_reported','Payment Reported On '||(v_row->>'number'),
  coalesce(v_name,'The Billed Account')||' Says '||to_char(p_amount,'FM999,999,999,990.00')||' Chips Was Sent. Check It, Then Mark The Invoice Paid.');
 RETURN jsonb_build_object('success',true,'operation_id',p_operation,'balance_changed',false);
END $$;

CREATE FUNCTION public.fn_accounting_answer_payment_report(p_user uuid,p_invoice uuid,p_report uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE v_number text;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF NOT public.fn_accounting_issuer_authority(p_user,p_invoice) THEN RAISE EXCEPTION 'Only the account that issued this invoice may answer' USING ERRCODE='42501'; END IF;
 UPDATE public.accounting_payment_reports SET answered_at=clock_timestamp(),answered_by=p_user WHERE operation_id=p_report AND invoice_id=p_invoice AND answered_at IS NULL;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',true,'duplicate',true); END IF;
 SELECT invoice_number INTO v_number FROM public.settlement_invoices WHERE id=p_invoice;
 PERFORM smarter_private.tell_invoice_party(p_invoice,p_user,'billed','invoice_payment_not_received','Payment Not Received On '||v_number,
  'The Payment You Reported Has Not Arrived. Check It And Report It Again When It Is Sent.');
 RETURN jsonb_build_object('success',true);
END $$;


REVOKE ALL ON FUNCTION public.fn_accounting_payer_authority(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_payer_authority(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.fn_accounting_correct_received_payment(uuid,uuid,uuid,uuid,numeric,numeric,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_correct_received_payment(uuid,uuid,uuid,uuid,numeric,numeric,numeric,text) TO service_role;
REVOKE ALL ON FUNCTION public.fn_accounting_report_payment(uuid,uuid,uuid,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_report_payment(uuid,uuid,uuid,numeric,text) TO service_role;
REVOKE ALL ON FUNCTION public.fn_accounting_answer_payment_report(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_answer_payment_report(uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_accounting_issuer_authority(p_user uuid, p_invoice uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT FROM public.settlement_invoices i
  WHERE i.id=p_invoice AND NOT smarter_private.test_identity_in_real_club(p_user,i.club_id) AND (
   -- The union issues every weekly square-up, whichever side owes the money.
   (i.invoice_type='union_weekly_squareup' AND public.fn_is_union_overseer((i.breakdown->>'union_id')::uuid,p_user))
   -- The club issues every bill to a super agent, agent or sub agent. The person
   -- billed never marks their own bill, even when they also help run the club.
   OR (i.source_credit_invoice_id IS NOT NULL AND EXISTS(
    SELECT FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
    JOIN public.club_members m ON m.club_id=a.club_id AND m.user_id=p_user
    WHERE ci.id=i.source_credit_invoice_id AND a.club_id=i.club_id AND a.user_id<>p_user
     AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin')))
  )
 )
$function$;

CREATE OR REPLACE FUNCTION public.fn_accounting_record_received_payment(p_user uuid, p_invoice uuid, p_operation uuid, p_amount numeric, p_expected_remaining numeric, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE;
 prior public.accounting_received_payments%ROWTYPE; owed numeric; paid numeric; remaining numeric; result jsonb; agent_id uuid; v_ref text;
BEGIN
 IF p_user IS NULL OR (NOT public.fn_caller_is_engine() AND auth.uid() IS DISTINCT FROM p_user) THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_operation IS NULL OR p_invoice IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2)
 OR p_amount::text IN('NaN','Infinity','-Infinity') OR p_expected_remaining IS NULL OR p_expected_remaining<=0
 OR p_expected_remaining::text IN('NaN','Infinity','-Infinity') OR p_expected_remaining<>round(p_expected_remaining,2)
 OR p_reference IS NULL OR length(btrim(p_reference)) NOT BETWEEN 1 AND 256
 THEN RAISE EXCEPTION 'Invalid payment' USING ERRCODE='22023'; END IF;
 IF NOT public.fn_accounting_issuer_authority(p_user,p_invoice) THEN RAISE EXCEPTION 'Only the account that issued this invoice may mark it paid' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('received-payment:'||p_operation::text,0));
 -- Match credit generation/payment lock order: agent, credit bill, document.
 SELECT ci.agent_id INTO agent_id FROM public.settlement_invoices i JOIN public.credit_invoices ci ON ci.id=i.source_credit_invoice_id WHERE i.id=p_invoice;
 IF agent_id IS NOT NULL THEN PERFORM 1 FROM public.agents a WHERE a.id=agent_id FOR UPDATE; END IF;
 SELECT ci.* INTO bill FROM public.credit_invoices ci JOIN public.settlement_invoices i ON i.source_credit_invoice_id=ci.id WHERE i.id=p_invoice FOR UPDATE OF ci;
 SELECT * INTO STRICT inv FROM public.settlement_invoices WHERE id=p_invoice FOR UPDATE;
 IF NOT public.fn_accounting_issuer_authority(p_user,p_invoice) THEN RAISE EXCEPTION 'Issuing authority changed' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM public.accounting_received_payments WHERE operation_id=p_operation;
 -- A payment that was undone is history, not a repeat of this one: marking the
 -- invoice paid again records a new payment under the same words, numbered.
 IF NOT FOUND THEN SELECT rp.* INTO prior FROM public.accounting_received_payments rp JOIN smarter_private.invoice_receipts x ON x.operation_id=rp.operation_id
  WHERE rp.invoice_id=p_invoice AND rp.reference=btrim(p_reference) AND x.amount>0; END IF;
 v_ref:=btrim(p_reference);
 IF EXISTS(SELECT FROM public.accounting_received_payments r WHERE r.invoice_id=p_invoice AND r.reference=v_ref) THEN
  v_ref:=left(v_ref,240)||' (#'||(1+(SELECT count(*) FROM public.accounting_received_payments r WHERE r.invoice_id=p_invoice AND r.corrects_operation_id IS NULL))||')';
 END IF;
 IF prior.operation_id IS NOT NULL THEN
  IF prior.invoice_id<>p_invoice OR prior.actor_id<>p_user OR prior.amount<>p_amount OR (prior.reference<>btrim(p_reference) AND prior.reference NOT LIKE replace(replace(replace(left(btrim(p_reference),240),'\','\\'),'%','\%'),'_','\_')||' (#%)')
  THEN RAISE EXCEPTION 'Payment operation conflict' USING ERRCODE='23505'; END IF;
  RETURN prior.result||jsonb_build_object('duplicate',true);
 END IF;
 IF inv.status='paid' OR bill.status='paid' THEN RAISE EXCEPTION 'Invoice changed. Reload before recording payment.' USING ERRCODE='PT409'; END IF;
 IF inv.status IN ('cancelled','disputed') THEN RAISE EXCEPTION 'Invoice is not open for payment' USING ERRCODE='22023'; END IF;
 IF inv.invoice_type='union_weekly_squareup' THEN
  owed:=greatest(round(abs(inv.net_amount)-coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=inv.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0);
  paid:=coalesce((inv.breakdown->>'paid_total')::numeric,0)+(SELECT coalesce(sum(r.amount),0) FROM public.accounting_received_payments r WHERE r.invoice_id=inv.id);
 ELSIF bill.id IS NOT NULL THEN
  IF bill.status NOT IN('pending','partial','overdue','paid') THEN RAISE EXCEPTION 'Credit invoice unavailable' USING ERRCODE='22023'; END IF;
  owed:=bill.debt_owed; paid:=bill.amount_paid;
 ELSE RAISE EXCEPTION 'Invoice is not payable' USING ERRCODE='22023'; END IF;
 IF owed IS NULL OR paid IS NULL OR owed::text IN('NaN','Infinity','-Infinity') OR paid::text IN('NaN','Infinity','-Infinity')
 OR paid<0 OR owed<>round(owed,2) OR paid<>round(paid,2) THEN RAISE EXCEPTION 'Invalid invoice balance' USING ERRCODE='23514'; END IF;
 remaining:=greatest(owed-paid,0);
 IF remaining<>p_expected_remaining THEN RAISE EXCEPTION 'Invoice changed. Reload before recording payment.' USING ERRCODE='PT409'; END IF;
 IF p_amount>remaining THEN RAISE EXCEPTION 'Payment exceeds remaining balance' USING ERRCODE='22023'; END IF;
 paid:=paid+p_amount; remaining:=remaining-p_amount;
 IF bill.id IS NOT NULL THEN
  UPDATE public.credit_invoices SET amount_paid=paid,amount_remaining=remaining,status=CASE WHEN remaining=0 THEN 'paid' ELSE 'partial' END,
   paid_at=CASE WHEN remaining=0 THEN now() ELSE paid_at END WHERE id=bill.id;
 END IF;
 UPDATE public.settlement_invoices SET status=CASE WHEN remaining=0 THEN 'paid' ELSE 'generated' END,updated_at=now() WHERE id=p_invoice;
 result:=jsonb_build_object('success',true,'invoice_id',p_invoice,'operation_id',p_operation,'amount',p_amount,
  'paid_total',paid,'remaining',remaining,'status',CASE WHEN remaining=0 THEN 'paid' ELSE 'partial' END,'chips_transferred',false);
 INSERT INTO public.accounting_received_payments VALUES(p_operation,p_invoice,p_user,p_amount,v_ref,now(),result);
 -- Recording a payment is the issuer's answer to a reported one.
 UPDATE public.accounting_payment_reports SET answered_at=clock_timestamp(),answered_by=p_user WHERE invoice_id=p_invoice AND answered_at IS NULL;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.ca_union_set_statement_paid(p_invoice_id uuid, p_paid boolean DEFAULT true, p_amount numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_uid      uuid := auth.uid();
  v_inv      settlement_invoices%ROWTYPE;
  v_reference text;
  v_receipt jsonb;
  v_shared numeric;
  v_prior public.accounting_received_payments%ROWTYPE;
  v_owed     numeric;
  v_prev     numeric;
  v_add      numeric;
  v_total    numeric;
  v_status   text;
  v_payments jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'sign in required' USING ERRCODE = '42501';
  END IF;

  -- lock the row: two union admins clicking at once must not both read the
  -- same paid_total and each add their payment to it
  SELECT * INTO v_inv FROM settlement_invoices
   WHERE id = p_invoice_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'statement not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_inv.invoice_type <> 'union_weekly_squareup' THEN
    RAISE EXCEPTION 'not a weekly square-up statement' USING ERRCODE = '22023';
  END IF;

  IF NOT public.fn_accounting_issuer_authority(v_uid, p_invoice_id) THEN
    RAISE EXCEPTION 'Only the union that issued this invoice may mark it paid' USING ERRCODE='42501';
  END IF;

  -- the amount owed is an absolute: a statement where the union owes the club
  -- is settled by the same act of paying it, in the other direction
  -- ... less every credit note that adjusts it and is not cancelled
  -- (2026-11-15, audit G4), never below zero.
  v_owed     := GREATEST(round(abs(COALESCE(v_inv.net_amount, 0)) - COALESCE((
                  SELECT SUM(cn.net_amount) FROM settlement_invoices cn
                   WHERE cn.adjusts_invoice_id = v_inv.id
                     AND cn.invoice_type = 'union_weekly_credit_note'
                     AND cn.status IS DISTINCT FROM 'cancelled'), 0), 2), 0);
  v_prev     := COALESCE((v_inv.breakdown->>'paid_total')::numeric, 0);
  SELECT coalesce(sum(r.amount),0) INTO v_shared FROM public.accounting_received_payments r WHERE r.invoice_id=p_invoice_id;
  v_prev := v_prev + v_shared;
  v_payments := COALESCE(v_inv.breakdown->'payments', '[]'::jsonb);

  IF p_paid IS NULL THEN
    RAISE EXCEPTION 'payment action is required' USING ERRCODE = '22023';
  END IF;
  IF v_inv.net_amount IS NULL OR EXISTS (
    SELECT 1 FROM unnest(ARRAY[v_inv.net_amount, v_prev]) n
    WHERE n::text IN ('NaN','Infinity','-Infinity') OR n <> round(n,2)
  ) OR v_prev < 0 THEN
    RAISE EXCEPTION 'statement amounts must be finite whole cents' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NOT NULL AND
    (p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount <= 0 OR p_amount <> round(p_amount,2)) THEN
    RAISE EXCEPTION 'payment amount must be positive finite whole cents' USING ERRCODE = '22023';
  END IF;

  IF p_paid AND p_amount IS NOT NULL AND nullif(btrim(p_note),'') IS NOT NULL THEN
    SELECT * INTO v_prior FROM public.accounting_received_payments
      WHERE invoice_id=p_invoice_id AND reference=btrim(p_note)
        AND operation_id IN (SELECT x.operation_id FROM smarter_private.invoice_receipts x WHERE x.invoice_id=p_invoice_id AND x.amount>0);
    IF FOUND THEN
      IF v_prior.actor_id<>v_uid OR v_prior.amount<>p_amount THEN
        RAISE EXCEPTION 'Payment operation conflict' USING ERRCODE='23505';
      END IF;
      RETURN v_prior.result || jsonb_build_object('duplicate',true,'owed',v_owed,
        'fully_settled',(v_prior.result->>'remaining')::numeric=0,
        'status',CASE WHEN (v_prior.result->>'remaining')::numeric=0 THEN 'paid' ELSE 'generated' END);
    END IF;
  END IF;
  IF v_inv.status IN ('disputed','cancelled') THEN
    RAISE EXCEPTION 'Statement unavailable' USING ERRCODE='22023';
  END IF;
  IF p_paid THEN
    IF v_inv.status='paid' AND v_shared=0 AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(v_payments) entry WHERE (entry->>'amount')::numeric>0
    ) THEN RAISE EXCEPTION 'Paid statement lacks a verifiable receipt' USING ERRCODE='22023'; END IF;
    IF v_owed=0 OR v_prev>=v_owed THEN
      RETURN jsonb_build_object('success',true,'already_settled',true,'invoice_id',p_invoice_id,
        'status',v_inv.status,'paid_total',v_prev,'owed',v_owed);
    END IF;
    v_add := coalesce(p_amount,v_owed-v_prev);
    v_reference := nullif(btrim(p_note),'');
    IF v_reference IS NULL AND p_amount IS NOT NULL AND v_add<v_owed-v_prev THEN
      RAISE EXCEPTION 'A partial payment needs a unique payment reference' USING ERRCODE='22023';
    END IF;
    v_receipt := public.fn_accounting_record_received_payment(v_uid,p_invoice_id,gen_random_uuid(),
      v_add,v_owed-v_prev,coalesce(v_reference,'Marked Paid In Club Arena'));
    RETURN v_receipt || jsonb_build_object('owed',v_owed,'fully_settled',(v_receipt->>'remaining')::numeric=0,
      'status',CASE WHEN (v_receipt->>'remaining')::numeric=0 THEN 'paid' ELSE 'generated' END);
  END IF;
  -- Legacy corrections apply only to a documented legacy payment. No
  -- reopened flag can erase an immutable receipt shared with Messenger.
  IF v_shared<>0 OR v_inv.status<>'paid' OR v_prev<=0 OR v_prev<>v_owed OR NOT EXISTS (
    SELECT FROM jsonb_array_elements(v_payments) entry WHERE (entry->>'amount')::numeric>0
  ) THEN
    RAISE EXCEPTION 'Only a legacy payment in full can be reopened' USING ERRCODE='22023';
  END IF;
    v_total  := 0;
    v_status := 'generated';
    v_payments := v_payments || jsonb_build_object(
      'amount', 0, 'reversal', true, 'at', now(), 'by', v_uid,
      'note', NULLIF(btrim(COALESCE(p_note, '')), ''));

  UPDATE settlement_invoices
     SET status     = v_status,
         updated_at = now(),
         breakdown  = COALESCE(breakdown, '{}'::jsonb) || jsonb_build_object(
           'paid_total', v_total,
           'paid_at',    CASE WHEN v_status = 'paid' THEN now() ELSE NULL END,
           'paid_by',    CASE WHEN v_status = 'paid' THEN v_uid  ELSE NULL END,
           'payments',   v_payments)
   WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'status', v_status,
    'paid_total', v_total,
    'owed', v_owed,
    'fully_settled', (v_status = 'paid'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_messenger_invoice_row(p_user uuid, p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE;
 v_owed numeric; v_paid numeric; v_remaining numeric; v_status text; v_payer text; v_payee text; v_purpose text;
 v_details jsonb:='[]'::jsonb; v_receipts jsonb; v_club text; v_union text; v_agent text;
 v_start timestamptz; v_end timestamptz; v_due timestamptz; v_paid_at timestamptz; v_kind text; v_direction text;
 v_issuer boolean; v_open boolean; v_report jsonb; v_previous jsonb; v_correct boolean;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 SELECT * INTO inv FROM public.settlement_invoices WHERE id=p_invoice;
 IF inv.id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO bill FROM public.credit_invoices WHERE id=inv.source_credit_invoice_id;
 SELECT c.name INTO v_club FROM public.clubs c WHERE c.id=inv.club_id;
 v_issuer:=public.fn_accounting_issuer_authority(p_user,inv.id);
 v_correct:=v_issuer AND inv.status NOT IN('cancelled','disputed') AND inv.invoice_type<>'union_weekly_superseded'
  AND coalesce(bill.status,'')<>'void' AND NOT EXISTS(SELECT FROM smarter_private.union_promo_statement_credits c WHERE c.invoice_id=inv.id);
 v_receipts:=coalesce((SELECT jsonb_agg(x.r ORDER BY x.at) FROM (
   SELECT rp.received_at at,jsonb_build_object('receipt_id',rp.operation_id,'amount',rp.amount,'original_amount',rp.original_amount,
    'reference',rp.reference,'received_at',rp.received_at,'can_correct',v_correct,'corrections',rp.corrections,
    'by_name',coalesce(nullif(btrim(pr.display_name),''),pr.username)) r
   FROM smarter_private.invoice_receipts rp LEFT JOIN public.profiles pr ON pr.id=rp.actor_id WHERE rp.invoice_id=inv.id
   UNION ALL
   SELECT (p->>'at')::timestamptz,jsonb_build_object('amount',(p->>'amount')::numeric,'reference',coalesce(p->>'note','Marked Paid'),
    'received_at',(p->>'at')::timestamptz,'by_name',coalesce(nullif(btrim(pr.display_name),''),pr.username))
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(inv.breakdown->'payments')='array' THEN inv.breakdown->'payments' ELSE '[]'::jsonb END) p
   LEFT JOIN public.profiles pr ON pr.id=(p->>'by')::uuid
   WHERE coalesce((p->>'reversal')::boolean,false)=false AND coalesce((p->>'amount')::numeric,0)>0) x),'[]'::jsonb);
 IF bill.id IS NOT NULL THEN
  v_kind:='credit';
  SELECT coalesce(nullif(btrim(pr.display_name),''),pr.username,'Agent') INTO v_agent
   FROM public.agents a LEFT JOIN public.profiles pr ON pr.id=a.user_id WHERE a.id=bill.agent_id;
  v_owed:=bill.debt_owed; v_paid:=bill.amount_paid;
  v_payer:=coalesce(v_agent,'Agent'); v_payee:=v_club;
  v_purpose:='Credit Line Used Minus Agent Wallet, Billed Before Monday Rakeback';
  v_details:=jsonb_build_array(jsonb_build_object('label','Credit Line Used','amount',bill.debt_owed));
  v_start:=coalesce(bill.period_start,(inv.breakdown->>'period_start')::timestamptz);
  v_end:=coalesce(bill.period_end,(inv.breakdown->>'period_end')::timestamptz);
  v_due:=coalesce(inv.due_at,bill.due_date);
  v_paid_at:=bill.paid_at;
  v_status:=CASE WHEN inv.status='cancelled' OR bill.status='void' THEN 'cancelled'
   WHEN inv.status='disputed' OR bill.status='disputed' THEN 'disputed' END;
 ELSIF inv.invoice_type='union_weekly_squareup' THEN
  v_kind:='union';
  v_direction:=inv.breakdown->>'direction';
  SELECT u.name INTO v_union FROM public.unions u WHERE u.id=(inv.breakdown->>'union_id')::uuid;
  v_union:=coalesce(v_union,inv.breakdown->>'union_name','Union');
  v_club:=coalesce(v_club,inv.breakdown->>'club_name','Club');
  v_owed:=greatest(round(abs(inv.net_amount)-coalesce((SELECT sum(cn.net_amount) FROM public.settlement_invoices cn WHERE cn.adjusts_invoice_id=inv.id AND cn.invoice_type='union_weekly_credit_note' AND cn.status IS DISTINCT FROM 'cancelled'),0),2),0);
  v_paid:=coalesce((inv.breakdown->>'paid_total')::numeric,0)+(SELECT coalesce(sum(rp.amount),0) FROM public.accounting_received_payments rp WHERE rp.invoice_id=inv.id);
  IF v_direction='union owes club' THEN v_payer:=v_union; v_payee:=v_club;
   v_purpose:='Weekly Settlement The Union Pays The Club';
  ELSE v_payer:=v_club; v_payee:=v_union;
   v_purpose:=CASE WHEN jsonb_typeof(inv.breakdown->'eco_components')='array' THEN 'ECO Fees On Club Profit For The Week' ELSE 'Weekly Settlement The Club Pays The Union' END;
  END IF;
  IF jsonb_typeof(inv.breakdown->'eco_components')='array' THEN
   v_details:=coalesce((SELECT jsonb_agg(jsonb_build_object(
     'label',initcap(coalesce(e->>'activity','Other'))||' ECO: '
      ||rtrim(rtrim(round((e->>'rate')::numeric*100,4)::text,'0'),'.')||'% Of '
      ||to_char((e->>'base')::numeric,'FM999,999,999,990.00'),
     'amount',abs((e->>'amount')::numeric)) ORDER BY e->>'activity')
    FROM jsonb_array_elements(inv.breakdown->'eco_components') e
    WHERE coalesce((e->>'amount')::numeric,0)<>0),'[]'::jsonb);
  END IF;
  IF jsonb_array_length(v_details)=0 AND abs(coalesce(inv.net_amount,0))>0 THEN
   v_details:=jsonb_build_array(jsonb_build_object('label','Weekly Settlement','amount',abs(inv.net_amount)));
  END IF;
  IF coalesce((inv.breakdown->>'presettled')::numeric,0)<>0 THEN
   v_details:=v_details||jsonb_build_array(jsonb_build_object('label','Already Settled During The Week','amount',-abs((inv.breakdown->>'presettled')::numeric)));
  END IF;
  v_details:=v_details||coalesce((SELECT jsonb_agg(jsonb_build_object('label','Credit Note '||cn.invoice_number,'amount',-abs(cn.net_amount)) ORDER BY cn.created_at)
   FROM public.settlement_invoices cn WHERE cn.adjusts_invoice_id=inv.id AND cn.invoice_type='union_weekly_credit_note' AND cn.status IS DISTINCT FROM 'cancelled'),'[]'::jsonb);
  v_start:=(inv.breakdown->>'period_start')::timestamptz;
  v_end:=(inv.breakdown->>'period_end')::timestamptz;
  v_due:=inv.due_at;
  v_paid_at:=coalesce((SELECT max(rp.received_at) FROM smarter_private.invoice_receipts rp WHERE rp.invoice_id=inv.id AND rp.amount>0),
   (inv.breakdown->>'paid_at')::timestamptz,CASE WHEN inv.status='paid' THEN inv.updated_at END);
  v_status:=CASE WHEN inv.status='cancelled' THEN 'cancelled' WHEN inv.status='disputed' THEN 'disputed' END;
 ELSE RETURN NULL; END IF;
 v_remaining:=greatest(coalesce(v_owed,0)-coalesce(v_paid,0),0);
 v_status:=coalesce(v_status,CASE WHEN v_paid>=v_owed THEN 'paid' WHEN v_due IS NOT NULL AND v_due<now() THEN 'overdue'
  WHEN v_paid>0 THEN 'partial' ELSE 'unpaid' END);
 v_open:=v_remaining>0 AND v_status NOT IN('paid','cancelled','disputed');
 -- What the other side says it sent. Only the issuer can turn it into Paid.
 IF v_open THEN
  SELECT jsonb_build_object('report_id',q.operation_id,'amount',q.amount,'note',q.note,'reported_at',q.reported_at,
    'by_name',coalesce(nullif(btrim(pr.display_name),''),pr.username)) INTO v_report
  FROM smarter_private.open_payment_reports q LEFT JOIN public.profiles pr ON pr.id=q.reporter_id WHERE q.invoice_id=inv.id;
 END IF;
 -- The same club's square-up for the week before, for a side by side.
 IF v_kind='union' AND v_start IS NOT NULL THEN
  SELECT jsonb_build_object('number',p.invoice_number,'player_win_loss',p.breakdown#>'{weekly_collection,player_win_loss}',
    'rake_generated',p.breakdown->'rake_generated','rakeback_credit',p.breakdown#>'{weekly_collection,rakeback_credit}',
    'net_after_advances',p.breakdown#>'{weekly_collection,net_after_advances}') INTO v_previous
  FROM public.settlement_invoices p WHERE p.club_id=inv.club_id AND p.invoice_type='union_weekly_squareup' AND p.status<>'cancelled'
   AND p.breakdown->>'union_id'=inv.breakdown->>'union_id' AND (p.breakdown->>'period_end')::timestamptz=v_start
   AND p.breakdown#>'{weekly_collection,version}'='1'::jsonb ORDER BY p.created_at DESC LIMIT 1;
 END IF;
 RETURN jsonb_build_object('id',inv.id,'number',inv.invoice_number,'kind',v_kind,
  'title',CASE WHEN v_kind='credit' THEN 'Agent Wallet Top-Up' ELSE 'Weekly Union Settlement' END,
  'payer_name',v_payer,'payee_name',v_payee,'purpose',v_purpose,'details',v_details,
  'period_start',v_start,'period_end',v_end,'due_at',v_due,
  'owed',v_owed,'paid',v_paid,'remaining',v_remaining,'status',v_status,'nothing_owed',coalesce(v_owed,0)=0,
  'can_carry',coalesce(inv.invoice_type='union_weekly_squareup' AND inv.breakdown->>'direction'='union owes club'
    AND inv.breakdown#>>'{weekly_collection,version}'='1' AND (inv.breakdown->>'period_end')::timestamptz=public.fn_union_week_start(now())
    AND inv.status IN ('generated','pending','overdue') AND v_remaining>0 AND v_remaining<=100
    AND public.fn_accounting_receiving_authority(p_user,inv.id)
    AND NOT EXISTS(SELECT FROM public.settlement_invoices adj WHERE adj.adjusts_invoice_id=inv.id),false),
  'carried', (SELECT carry FROM smarter_private.union_promo_statement_credits WHERE invoice_id=inv.id),
  'can_mark_paid',v_open AND v_issuer,
  'payment_report',v_report,'can_report_payment',v_open AND NOT v_issuer AND v_report IS NULL AND public.fn_accounting_payer_authority(p_user,inv.id),
  'previous',v_previous,
  'issuer_name',CASE WHEN v_kind='credit' THEN v_club ELSE v_union END,
  'paid_at',CASE WHEN v_status='paid' THEN v_paid_at END,
  'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club)
 || CASE
 WHEN v_kind='credit' AND inv.breakdown#>'{weekly_credit_basis,version}'='1'::jsonb THEN
  jsonb_build_object('calculation',jsonb_build_object('weekly_credit_basis',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_credit_basis') WHERE key IN('version','credit_line','agent_wallet_before_rakeback')),
   'issued_amount',bill.debt_owed))
 WHEN v_kind='union' AND inv.breakdown#>'{weekly_collection,version}'='1'::jsonb THEN
  jsonb_build_object('purpose','Weekly Player Result After Club Rakeback','details','[]'::jsonb,'calculation',jsonb_build_object('weekly_collection',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(inv.breakdown->'weekly_collection') WHERE key IN('version','basis','player_win_loss','rakeback_credit','union_promo_credit','promo_cash','promo_event','promo_fees','promo_credit_carried','net_before_advances','prior_advance_to_union','net_after_advances')),
   'weekly_player_results',(SELECT jsonb_object_agg(key,value)
    FROM jsonb_each(CASE WHEN jsonb_typeof(inv.breakdown->'weekly_player_results')='object' THEN inv.breakdown->'weekly_player_results' ELSE '{}'::jsonb END)
    WHERE key IN('version','sign_convention','cash_net_loss','tournament_net_loss','total_net_loss','rakeback_credit','eco_charge','weekly_net_due_to_union')),
   'weekly_rake',jsonb_build_object('rake_generated',inv.breakdown->'rake_generated','union_fee_kept',inv.breakdown->'union_fee_kept'),
   'eco_components',coalesce((SELECT jsonb_agg(jsonb_build_object('activity',e->'activity','rate',e->'rate','base',e->'base','amount',e->'amount') ORDER BY e->>'activity')
     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(inv.breakdown->'eco_components')='array' THEN inv.breakdown->'eco_components' ELSE '[]'::jsonb END) e),'[]'::jsonb),'issued_amount',abs(inv.net_amount)))
 ELSE '{}'::jsonb END;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_messenger_receivables(p_user uuid, p_club uuid, p_period_end timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 WITH eligible AS (
 SELECT i.*,c.name club_name,coalesce(pr.display_name,pr.username,'Agent') agent_name,
   coalesce((i.breakdown->>'period_end')::timestamptz,ci.period_end::timestamptz) week_end,
   CASE WHEN ci.id IS NOT NULL THEN ci.debt_owed ELSE greatest(round(abs(i.net_amount)-coalesce((SELECT sum(n.net_amount) FROM public.settlement_invoices n WHERE n.adjusts_invoice_id=i.id AND n.invoice_type='union_weekly_credit_note' AND n.status IS DISTINCT FROM 'cancelled'),0),2),0) END owed,
   CASE WHEN ci.id IS NOT NULL THEN ci.amount_paid ELSE coalesce((i.breakdown->>'paid_total')::numeric,0)+(SELECT coalesce(sum(r.amount),0) FROM public.accounting_received_payments r WHERE r.invoice_id=i.id) END paid
 FROM public.settlement_invoices i JOIN public.clubs c ON c.id=i.club_id
 LEFT JOIN public.credit_invoices ci ON ci.id=i.source_credit_invoice_id
 LEFT JOIN public.agents a ON a.id=ci.agent_id LEFT JOIN public.profiles pr ON pr.id=a.user_id
 WHERE (public.fn_accounting_receiving_authority(p_user,i.id) OR public.fn_accounting_issuer_authority(p_user,i.id))
 AND i.status IS DISTINCT FROM 'cancelled' AND (ci.id IS NULL OR ci.status IN('pending','partial','overdue','paid'))
 AND (i.club_id=p_club OR (i.invoice_type='union_weekly_squareup' AND EXISTS(SELECT FROM public.clubs selected WHERE selected.id=p_club AND selected.union_id=(i.breakdown->>'union_id')::uuid)))
 ), selected AS (SELECT * FROM eligible WHERE week_end=coalesce(p_period_end,(SELECT max(week_end) FROM eligible)))
 SELECT jsonb_build_object('success',true,'weeks',coalesce((SELECT jsonb_agg(w.week_end ORDER BY w.week_end DESC) FROM (SELECT DISTINCT week_end FROM eligible WHERE week_end IS NOT NULL) w),'[]'::jsonb),
 'invoices',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'club_id',i.club_id,'club_name',i.club_name,
 'recipient',CASE WHEN i.source_credit_invoice_id IS NULL THEN i.club_name ELSE i.agent_name END,
 'kind',CASE WHEN i.source_credit_invoice_id IS NULL THEN 'union' ELSE 'credit' END,'period_end',i.week_end,
 'direction',CASE WHEN i.source_credit_invoice_id IS NULL AND i.breakdown->>'direction'='union owes club' THEN 'Union pays club' ELSE 'Payment to receive' END,
 'owed',i.owed,'paid',i.paid,'remaining',greatest(i.owed-i.paid,0),'status',CASE WHEN i.paid>=i.owed THEN 'paid' WHEN i.paid>0 THEN 'partial' ELSE 'unpaid' END,
 'receipts',(SELECT coalesce(jsonb_agg(jsonb_build_object('amount',r.amount,'reference',r.reference,'received_at',r.received_at) ORDER BY r.received_at),'[]'::jsonb) FROM smarter_private.invoice_receipts r WHERE r.invoice_id=i.id)) ORDER BY i.club_name,i.agent_name,i.id) FROM selected i),'[]'::jsonb)) INTO result;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_messenger_workspace_receipts(p_user uuid, p_club uuid)
 RETURNS TABLE(receipt_key text, invoice_id uuid, invoice_number text, club_id uuid, amount numeric, reference text, received_at timestamp with time zone, by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_is_union boolean; v_overseer boolean; v_manager boolean;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_club IS NULL THEN RAISE EXCEPTION 'Club required' USING ERRCODE='22023'; END IF;
 v_is_union:=EXISTS(SELECT FROM public.unions u WHERE u.id=p_club);
 v_overseer:=v_is_union AND public.fn_is_union_overseer(p_club,p_user);
 v_manager:=EXISTS(SELECT FROM public.club_members m WHERE m.club_id=p_club AND m.user_id=p_user
  AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'));
 RETURN QUERY
 WITH cand AS (
  SELECT i.id,i.invoice_number,i.club_id,i.breakdown FROM public.settlement_invoices i
  WHERE i.source_credit_invoice_id IS NOT NULL AND i.club_id=p_club AND public.fn_accounting_receiving_authority(p_user,i.id)
  UNION
  SELECT i.id,i.invoice_number,i.club_id,i.breakdown FROM public.settlement_invoices i
  WHERE i.invoice_type='union_weekly_squareup' AND (
   (v_overseer AND (i.breakdown->>'union_id')::uuid=p_club)
   OR (v_manager AND NOT v_is_union AND i.club_id=p_club))
 )
 SELECT 'r:'||rp.operation_id::text,c.id,c.invoice_number,c.club_id,rp.amount,rp.reference,rp.received_at,
  CASE WHEN rp.actor_id IS NULL THEN 'Club Arena System'
   ELSE coalesce(nullif(btrim(pr.display_name),''),nullif(btrim(pr.username),''),'Unnamed Member') END
 FROM cand c JOIN smarter_private.invoice_receipts rp ON rp.invoice_id=c.id
 LEFT JOIN public.profiles pr ON pr.id=rp.actor_id
 UNION ALL
 SELECT 'b:'||c.id::text||':'||p.n::text,c.id,c.invoice_number,c.club_id,(p.v->>'amount')::numeric,coalesce(p.v->>'note','Marked Paid'),
  (p.v->>'at')::timestamptz,
  CASE WHEN nullif(p.v->>'by','') IS NULL THEN 'Club Arena System'
   ELSE coalesce(nullif(btrim(pr.display_name),''),nullif(btrim(pr.username),''),'Unnamed Member') END
 FROM cand c
 CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.breakdown->'payments')='array' THEN c.breakdown->'payments' ELSE '[]'::jsonb END) WITH ORDINALITY p(v,n)
 LEFT JOIN public.profiles pr ON pr.id::text=p.v->>'by'
 WHERE coalesce((p.v->>'reversal')::boolean,false)=false AND coalesce((p.v->>'amount')::numeric,0)>0;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_messenger_paid_history(p_user uuid, p_club uuid, p_limit integer DEFAULT 25, p_before_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_rows jsonb; v_count bigint; v_more boolean; v_cursor jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_club IS NULL THEN RAISE EXCEPTION 'Club required' USING ERRCODE='22023'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR (p_before_at IS NULL)<>(p_before_key IS NULL)
 OR (p_before_key IS NOT NULL AND length(p_before_key)>200) THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 WITH allr AS (
  SELECT * FROM public.fn_messenger_workspace_receipts(p_user,p_club)
 ), page AS (
  SELECT a.*,row_number() OVER (ORDER BY a.received_at DESC,a.receipt_key DESC) AS n FROM allr a
  WHERE p_before_at IS NULL OR (a.received_at,a.receipt_key)<(p_before_at,p_before_key)
  ORDER BY a.received_at DESC,a.receipt_key DESC LIMIT p_limit+1
 ), shown AS (
  SELECT page.*,public.fn_messenger_invoice_row(p_user,page.invoice_id) AS inv FROM page WHERE page.n<=p_limit
 )
 SELECT (SELECT count(*) FROM allr),
  (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'key',x.receipt_key,'receipt_id',CASE WHEN x.receipt_key LIKE 'r:%' THEN substr(x.receipt_key,3) END,
    'original_amount',(SELECT v.original_amount FROM smarter_private.invoice_receipts v WHERE 'r:'||v.operation_id::text=x.receipt_key AND v.invoice_id=x.invoice_id),'invoice_id',x.invoice_id,'number',coalesce(x.invoice_number,x.inv->>'number'),
    'title',x.inv->>'title','kind',x.inv->>'kind','payer_name',x.inv->>'payer_name','payee_name',x.inv->>'payee_name',
    'amount',x.amount,'by_name',x.by_name,'received_at',x.received_at,'reference',x.reference,
    'club_id',x.club_id,'club_name',x.inv->>'club_name','period_start',x.inv->'period_start','period_end',x.inv->'period_end',
    'invoice_status',x.inv->>'status') ORDER BY x.n),'[]'::jsonb) FROM shown x),
  EXISTS(SELECT FROM page WHERE page.n>p_limit),
  (SELECT jsonb_build_object('before_at',page.received_at,'before_key',page.receipt_key) FROM page WHERE page.n=p_limit)
 INTO v_count,v_rows,v_more,v_cursor;
 RETURN jsonb_build_object('success',true,'rows',v_rows,'total_count',v_count,'next_cursor',CASE WHEN v_more THEN v_cursor END);
END $function$;

CREATE OR REPLACE FUNCTION public.fn_union_balance_board(p_user uuid, p_union uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_out jsonb; v_name text; v_clubs jsonb; v_owed numeric; v_owes numeric; v_sum_owed numeric; v_sum_owes numeric;
 v_unassigned constant uuid:='00000000-0000-0000-0000-000000000000';
 v_week_end timestamptz:=public.fn_union_week_start(now());
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_union IS NULL OR NOT EXISTS(SELECT FROM public.unions u WHERE u.id=p_union) THEN RAISE EXCEPTION 'Union required' USING ERRCODE='22023'; END IF;
 IF NOT public.fn_is_union_overseer(p_union,p_user) THEN RAISE EXCEPTION 'Only the union owner, co-owner or admin may read the balance board' USING ERRCODE='42501'; END IF;
 v_out:=public.fn_messenger_outstanding_invoices(p_user,p_union);
 v_name:=v_out->'club'->>'name';
 v_owed:=coalesce((v_out->'totals'->>'owed_to_club')::numeric,0);
 v_owes:=coalesce((v_out->'totals'->>'club_owes')::numeric,0);
 WITH o AS (
  SELECT coalesce((x.r->>'club_id')::uuid,v_unassigned) AS club_id,x.side,(x.r->>'remaining')::numeric AS rem,x.r->>'status' AS st,
   (x.r->>'due_at')::timestamptz AS due,(x.r->>'period_start')::timestamptz AS ws,(x.r->>'period_end')::timestamptz AS we,x.r->>'club_name' AS cname
  FROM (SELECT 'owes_union' AS side,r FROM jsonb_array_elements(coalesce(v_out->'owed_to_club','[]'::jsonb)) r
        UNION ALL SELECT 'union_owes',r FROM jsonb_array_elements(coalesce(v_out->'club_owes','[]'::jsonb)) r) x
 ), rc AS (
  SELECT coalesce(w.club_id,v_unassigned) AS club_id,w.amount,w.by_name,w.received_at,w.invoice_number,w.receipt_key
  FROM public.fn_messenger_workspace_receipts(p_user,p_union) w
 ), cs AS (
  SELECT uc.club_id FROM public.union_clubs uc WHERE uc.union_id=p_union
  UNION SELECT o.club_id FROM o
  UNION SELECT rc.club_id FROM rc WHERE rc.received_at>=now()-interval '14 days'
 ), per AS (
  SELECT cs.club_id,
   CASE WHEN cs.club_id=v_unassigned THEN 'Unassigned Invoices'
    ELSE coalesce(nullif(btrim(c.name),''),(SELECT max(o.cname) FROM o WHERE o.club_id=cs.club_id),'Club') END AS club_name,
   EXISTS(SELECT FROM public.union_clubs uc WHERE uc.union_id=p_union AND uc.club_id=cs.club_id) AS is_member,
   cs.club_id=p_union AS is_union_club,
   coalesce((SELECT sum(o.rem) FROM o WHERE o.club_id=cs.club_id AND o.side='owes_union'),0) AS owes_union,
   coalesce((SELECT sum(o.rem) FROM o WHERE o.club_id=cs.club_id AND o.side='union_owes'),0) AS union_owes,
   (SELECT count(*) FROM o WHERE o.club_id=cs.club_id) AS open_count,
   (SELECT count(*) FROM o WHERE o.club_id=cs.club_id AND o.due<now()) AS overdue_count,
   (SELECT min(o.due) FROM o WHERE o.club_id=cs.club_id) AS oldest_due,
   (SELECT o.ws FROM o WHERE o.club_id=cs.club_id ORDER BY o.we NULLS LAST,o.due NULLS LAST LIMIT 1) AS oldest_ws,
   (SELECT o.we FROM o WHERE o.club_id=cs.club_id ORDER BY o.we NULLS LAST,o.due NULLS LAST LIMIT 1) AS oldest_we,
   coalesce((SELECT sum(rc.amount) FROM rc WHERE rc.club_id=cs.club_id AND rc.received_at>=now()-interval '14 days'),0) AS paid_14,
   (SELECT jsonb_build_object('amount',rc.amount,'by_name',rc.by_name,'received_at',rc.received_at,'invoice_number',rc.invoice_number)
     FROM rc WHERE rc.club_id=cs.club_id AND rc.amount>0 ORDER BY rc.received_at DESC,rc.receipt_key DESC LIMIT 1) AS last_payment,
   -- The week that just closed: this club's invoice from the union.
   (SELECT jsonb_build_object('invoice_id',i.id,'number',w.r->'number','payer_name',w.r->'payer_name','owed',w.r->'owed','paid',w.r->'paid',
      'remaining',w.r->'remaining','status',w.r->'status','nothing_owed',w.r->'nothing_owed','reported',w.r->'payment_report',
      'delivered',EXISTS(SELECT FROM public.accounting_invoice_deliveries d WHERE d.invoice_id=i.id))
     FROM public.settlement_invoices i CROSS JOIN LATERAL (SELECT public.fn_messenger_invoice_row(p_user,i.id) AS r) w
     WHERE i.club_id=cs.club_id AND i.invoice_type='union_weekly_squareup' AND i.status<>'cancelled' AND i.breakdown->>'union_id'=p_union::text
      AND (i.breakdown->>'period_end')::timestamptz=v_week_end ORDER BY i.created_at DESC LIMIT 1) AS week_invoice,
   -- What that club's own agents still owe it, every week, and who got a statement.
   (SELECT jsonb_build_object('open_count',count(*) FILTER(WHERE ci.status IN('pending','partial','overdue') AND ci.amount_remaining>0),
      'open_amount',coalesce(sum(ci.amount_remaining) FILTER(WHERE ci.status IN('pending','partial','overdue')),0),
      'overdue_count',count(*) FILTER(WHERE ci.status IN('pending','partial','overdue') AND ci.amount_remaining>0 AND ci.due_date<now()),
      'week_billed',count(*) FILTER(WHERE ci.period_end=v_week_end AND ci.status<>'void'),
      'week_paid',count(*) FILTER(WHERE ci.period_end=v_week_end AND ci.status='paid'))
     FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id WHERE a.club_id=cs.club_id) AS agent_bills,
   (SELECT count(*) FROM public.agent_weekly_statement_deliveries d WHERE d.club_id=cs.club_id AND d.period_end=v_week_end) AS statements_sent
  FROM cs LEFT JOIN public.clubs c ON c.id=cs.club_id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'club_id',CASE WHEN per.club_id=v_unassigned THEN NULL ELSE per.club_id END,'club_name',per.club_name,
   'is_member',per.is_member,'is_union_club',per.is_union_club,
   'owes_union',per.owes_union,'union_owes',per.union_owes,'net',per.owes_union-per.union_owes,
   'direction',CASE WHEN per.owes_union>per.union_owes THEN 'owes_union' WHEN per.union_owes>per.owes_union THEN 'owed_by_union' ELSE 'settled' END,
   'open_count',per.open_count,'overdue_count',per.overdue_count,
   'oldest_due_at',per.oldest_due,'oldest_week_start',per.oldest_ws,'oldest_week_end',per.oldest_we,
   'days_overdue',CASE WHEN per.oldest_due<now() THEN floor(extract(epoch FROM now()-per.oldest_due)/86400)::int ELSE 0 END,
   'paid_last_14_days',per.paid_14,'last_payment',per.last_payment,
   'week_invoice',per.week_invoice,'agent_bills',per.agent_bills,'statements_sent',per.statements_sent)
  ORDER BY (per.open_count=0),abs(per.owes_union-per.union_owes) DESC,per.club_name),'[]'::jsonb),
  coalesce(sum(per.owes_union),0),coalesce(sum(per.union_owes),0)
 INTO v_clubs,v_sum_owed,v_sum_owes FROM per;
 RETURN jsonb_build_object('success',true,'as_of',now(),
  'union',jsonb_build_object('id',p_union,'name',v_name),
  'week',jsonb_build_object('period_start',public.fn_union_prev_week_start(now()),'period_end',v_week_end),
  'clubs',v_clubs,
  'totals',jsonb_build_object('owed_to_union',v_owed,'union_owes',v_owes,'net',v_owed-v_owes,
   'open_count',jsonb_array_length(coalesce(v_out->'owed_to_club','[]'::jsonb))+jsonb_array_length(coalesce(v_out->'club_owes','[]'::jsonb)),
   'overdue_count',(SELECT coalesce(sum((c->>'overdue_count')::int),0) FROM jsonb_array_elements(v_clubs) c),
   'paid_last_14_days',(SELECT coalesce(sum((c->>'paid_last_14_days')::numeric),0) FROM jsonb_array_elements(v_clubs) c),
   'club_count',jsonb_array_length(v_clubs),
   'reconciled',v_sum_owed=v_owed AND v_sum_owes=v_owes));
END $function$;

CREATE OR REPLACE FUNCTION public.fn_agent_weekly_statement_build(p_agent uuid, p_club uuid, p_period_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s jsonb; v_self jsonb; v_start timestamptz; v_club text; v_owner uuid; v_name text; v_rate numeric;
 v_lines jsonb; v_bill_id uuid; v_bill jsonb; v_receipts jsonb; v_receipts_total numeric; v_players_paid numeric;
 v_payer text; v_payer_kind text; v_bottom jsonb; v_totals jsonb; v_previous jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_agent IS NULL OR p_club IS NULL OR p_period_end IS NULL THEN RETURN NULL; END IF;
 SELECT st.statement INTO s FROM smarter_private.weekly_agent_statements st
  WHERE st.period_end=p_period_end AND st.club_id=p_club AND st.agent_user_id=p_agent;
 IF s IS NULL OR jsonb_typeof(s->'people') IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
 v_start:=(s->>'period_start')::timestamptz;
 SELECT p INTO v_self FROM jsonb_array_elements(s->'people') p WHERE p->>'user_id'=p_agent::text LIMIT 1;
 SELECT c.name,c.owner_id INTO v_club,v_owner FROM public.clubs c WHERE c.id=p_club;
 v_club:=coalesce(v_club,'Club');
 SELECT coalesce(nullif(btrim(pr.display_name),''),pr.username) INTO v_name FROM public.profiles pr WHERE pr.id=p_agent;
 v_name:=coalesce(v_name,v_self->>'name','Agent');
 SELECT a.commission_rate INTO v_rate FROM public.agents a WHERE a.club_id=p_club AND a.user_id=p_agent
  ORDER BY (a.status='active') DESC,a.created_at DESC LIMIT 1;

 -- The agent's own play is one line; each direct player is a line; each
 -- direct sub agent is one line with their whole downline rolled up, and
 -- 'members' names every person inside that roll-up with their own numbers.
 WITH people AS (
  SELECT p,(SELECT array_agg(x ORDER BY o) FROM jsonb_array_elements_text(p->'path') WITH ORDINALITY t(x,o)) AS path
  FROM jsonb_array_elements(s->'people') p
 ), branch AS (
  SELECT CASE WHEN cardinality(path)<=1 THEN p_agent::text ELSE path[2] END AS key,cardinality(path)<=1 AS is_self,cardinality(path) AS level,path,p FROM people
 ), grouped AS (
  SELECT key,bool_or(is_self) AS is_self,count(*) AS people,
   coalesce(sum((p->>'fees')::numeric),0) AS rake,coalesce(sum((p->>'player_rakeback')::numeric),0) AS rakeback,
   sum((p->>'cash_fees')::numeric) AS cash_rake,sum((p->>'tournament_fees')::numeric) AS tournament_rake,
   sum((p->>'poker_net')::numeric) AS win_loss,sum((p->>'agent_commission')::numeric) FILTER(WHERE p->>'user_id'=key) AS agent_rakeback,
   jsonb_agg(jsonb_build_object('user_id',p->>'user_id','name',coalesce(p->>'name','Player'),'role',p->>'role','level',level,
    'rake',coalesce((p->>'fees')::numeric,0),'rakeback',coalesce((p->>'player_rakeback')::numeric,0),
    'cash_rake',(p->>'cash_fees')::numeric,'tournament_rake',(p->>'tournament_fees')::numeric,'win_loss',(p->>'poker_net')::numeric,
    'agent_rakeback',(p->>'agent_commission')::numeric,
    'hands',coalesce((p->>'cash_fee_entries')::numeric,0),'tournaments',coalesce((p->>'tournament_fee_entries')::numeric,0)) ORDER BY path) AS members,
   coalesce(sum((p->>'cash_fee_entries')::numeric),0) AS hands,coalesce(sum((p->>'tournament_fee_entries')::numeric),0) AS tournaments,
   max(CASE WHEN p->>'user_id'=key THEN p->>'name' END) AS name,max(CASE WHEN p->>'user_id'=key THEN p->>'role' END) AS role
  FROM branch GROUP BY key
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',g.key,'name',CASE WHEN g.is_self THEN v_name ELSE coalesce(g.name,'Player') END,
   'kind',CASE WHEN g.is_self THEN 'self' WHEN g.people>1 OR g.role IN('agent','super_agent','sub_agent') THEN 'sub_agent' ELSE 'player' END,
   'role',g.role,'people',g.people,'cash_rake',g.cash_rake,'tournament_rake',g.tournament_rake,'win_loss',g.win_loss,'agent_rakeback',g.agent_rakeback,
   'members',CASE WHEN g.people>1 THEN g.members ELSE '[]'::jsonb END,'rake',g.rake,'rakeback',g.rakeback,'hands',g.hands,'tournaments',g.tournaments)
   ORDER BY g.is_self DESC,g.rake DESC,lower(coalesce(g.name,'')),g.key),'[]'::jsonb)
 INTO v_lines FROM grouped g;

 v_totals:=jsonb_build_object(
  'total_rake',(s->'totals'->>'fees')::numeric,
  'cash_rake',(SELECT sum((p->>'cash_fees')::numeric) FROM jsonb_array_elements(s->'people') p),
  'tournament_rake',(SELECT sum((p->>'tournament_fees')::numeric) FROM jsonb_array_elements(s->'people') p),
  'win_loss',(s->'totals'->>'poker_net')::numeric,
  'players_rakeback_total',(s->'totals'->>'player_rakeback')::numeric,
  'rakeback_earned',(v_self->>'agent_commission')::numeric,
  'own_play_commission',(v_self->>'own_play_commission')::numeric,
  'downline_commission',(v_self->>'downline_commission')::numeric,
  'received',(v_self->>'agent_gross')::numeric,
  'passed_to_sub_agents',(v_self->>'sent_to_agents')::numeric,
  'players_rakeback_paid',(v_self->>'sent_to_players')::numeric,
  'net_kept',(v_self->>'agent_net')::numeric,
  'rate',v_rate);
 -- The same agent's stored book for the week before, for a side by side.
 SELECT jsonb_build_object('total_rake',(p.statement->'totals'->>'fees')::numeric,'win_loss',(p.statement->'totals'->>'poker_net')::numeric,
   'rakeback_earned',(x->>'agent_commission')::numeric,'net_kept',(x->>'agent_net')::numeric) INTO v_previous
 FROM smarter_private.weekly_agent_statements p LEFT JOIN LATERAL jsonb_array_elements(p.statement->'people') x ON x->>'user_id'=p_agent::text
 WHERE p.period_end=v_start AND p.club_id=p_club AND p.agent_user_id=p_agent LIMIT 1;

 -- Monday commission receipts paid into this agent's wallet for the week.
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'amount',i.net_amount,'from_type',i.from_entity_type,
   'from_name',CASE WHEN i.from_entity_type='club' THEN v_club ELSE coalesce(nullif(btrim(fp.display_name),''),fp.username,'Upline Agent') END,
   'paid_at',coalesce(i.transferred_at,i.created_at)) ORDER BY i.created_at,i.invoice_number),'[]'::jsonb),coalesce(sum(i.net_amount),0)
 INTO v_receipts,v_receipts_total
 FROM public.settlement_invoices i LEFT JOIN public.profiles fp ON i.from_entity_type='agent' AND fp.id::text=i.from_entity_id
 WHERE i.club_id=p_club AND i.to_entity_type='agent' AND i.to_entity_id=p_agent::text
  AND i.invoice_type IN('club_to_agent','agent_to_subagent') AND i.breakdown->>'category'='commission'
  AND (i.breakdown->>'period_start')::timestamptz=v_start AND i.status IS DISTINCT FROM 'cancelled';
 SELECT coalesce(sum(i.net_amount),0) INTO v_players_paid FROM public.settlement_invoices i
 WHERE i.club_id=p_club AND i.from_entity_type='agent' AND i.from_entity_id=p_agent::text AND i.invoice_type='agent_to_player'
  AND i.breakdown->>'category'='rakeback' AND (i.breakdown->>'period_start')::timestamptz=v_start AND i.status IS DISTINCT FROM 'cancelled';

 -- The Monday credit bill for this agent and week, if one was issued.
 SELECT i.id INTO v_bill_id FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
  JOIN public.settlement_invoices i ON i.source_credit_invoice_id=ci.id
 WHERE a.club_id=p_club AND a.user_id=p_agent AND ci.period_end=p_period_end
  AND ci.status IS DISTINCT FROM 'void' AND i.status IS DISTINCT FROM 'cancelled'
 ORDER BY ci.created_at DESC LIMIT 1;
 IF v_bill_id IS NOT NULL THEN
  v_bill:=public.fn_messenger_invoice_row(p_agent,v_bill_id);
  v_bill:=jsonb_build_object('id',v_bill->'id','number',v_bill->'number','title',v_bill->'title','purpose',v_bill->'purpose',
   'owed',v_bill->'owed','paid',v_bill->'paid','remaining',v_bill->'remaining','status',v_bill->'status',
   'due_at',v_bill->'due_at','paid_at',v_bill->'paid_at');
 END IF;

 IF v_bill IS NOT NULL AND (v_bill->>'owed')::numeric>0 THEN
  v_bottom:=jsonb_build_object('direction','agent_owes_club','amount',(v_bill->>'owed')::numeric,'counterparty',v_club,
   'document','invoice','invoice_id',v_bill->'id','number',v_bill->'number','numbers',jsonb_build_array(v_bill->'number'),
   'status',v_bill->'status','paid',(v_bill->>'paid')::numeric,'remaining',(v_bill->>'remaining')::numeric,'due_at',v_bill->'due_at');
 ELSIF v_receipts_total>0 THEN
  SELECT CASE WHEN bool_and(r->>'from_type'='club') THEN 'club' ELSE 'agent' END,
   CASE WHEN bool_and(r->>'from_type'='club') THEN v_club ELSE min(r->>'from_name') END
  INTO v_payer_kind,v_payer FROM jsonb_array_elements(v_receipts) r;
  v_bottom:=jsonb_build_object('direction',CASE WHEN v_payer_kind='club' THEN 'club_owes_agent' ELSE 'upline_owes_agent' END,
   'amount',v_receipts_total,'counterparty',v_payer,'document','receipt','invoice_id',v_receipts->0->'id',
   'number',v_receipts->0->'number','numbers',(SELECT jsonb_agg(r->'number') FROM jsonb_array_elements(v_receipts) r),
   'status','paid','paid',v_receipts_total,'remaining',0,'paid_to','agent_wallet');
 ELSE
  v_bottom:=jsonb_build_object('direction','none','amount',0,'counterparty',v_club,'document',NULL,'status','nothing_owed',
   'paid',0,'remaining',0,'numbers','[]'::jsonb);
 END IF;

 RETURN jsonb_build_object('success',true,'available',true,'version',1,
  'agent',jsonb_build_object('user_id',p_agent,'name',v_name),
  'club',jsonb_build_object('id',p_club,'name',v_club),
  'week',jsonb_build_object('period_start',v_start,'period_end',p_period_end,'timezone','America/Chicago'),
  'lines',v_lines,'totals',v_totals,'previous',v_previous,'bill',v_bill,'wallet_receipts',v_receipts,'bottom_line',v_bottom,
  'is_club_owner',v_owner IS NOT DISTINCT FROM p_agent,
  'has_activity',(coalesce((s->'totals'->>'fees')::numeric,0)<>0 OR coalesce((v_self->>'agent_gross')::numeric,0)<>0
   OR coalesce((v_self->>'sent_to_players')::numeric,0)<>0 OR v_bill IS NOT NULL),
  'reconciliation',jsonb_build_object(
   'wallet_receipts_total',v_receipts_total,'received_in_book',(v_self->>'agent_gross')::numeric,
   'wallet_receipts_match',v_receipts_total=coalesce((v_self->>'agent_gross')::numeric,0),
   'player_receipts_total',v_players_paid,'players_paid_in_book',(v_self->>'sent_to_players')::numeric,
   'player_receipts_match',v_players_paid=coalesce((v_self->>'sent_to_players')::numeric,0)));
END $function$;

CREATE OR REPLACE FUNCTION public.fn_deliver_agent_weekly_statements(p_now timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_now timestamptz:=coalesce(p_now,clock_timestamp()); v_start timestamptz; v_end timestamptz; v_result jsonb;
 rec record; b jsonb; v_sender uuid; v_page uuid; v_conv uuid; v_msg uuid; v_note uuid; v_body text; v_head text; v_meta jsonb;
 v_week text; v_sent int:=0; v_skipped int:=0; v_failed int:=0; v_already int:=0; v_quiet int:=0; v_errors jsonb:='[]'::jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF NOT public.fn_agent_statement_window_open(v_now) THEN
  RETURN jsonb_build_object('success',true,'skipped','outside_window','checked_at',v_now);
 END IF;
 v_end:=public.fn_union_week_start(v_now);
 v_start:=public.fn_union_prev_week_start(v_now);
 IF NOT pg_try_advisory_xact_lock(hashtextextended('agent-weekly-statements:'||extract(epoch FROM v_end)::text,0)) THEN
  RETURN jsonb_build_object('success',true,'skipped','busy','period_end',v_end);
 END IF;
 INSERT INTO public.agent_weekly_statement_runs AS r(period_end,period_start,attempts,last_attempt_at)
 VALUES(v_end,v_start,1,v_now)
 ON CONFLICT(period_end) DO UPDATE SET attempts=r.attempts+1,last_attempt_at=v_now;
 IF NOT EXISTS(SELECT FROM smarter_private.weekly_agent_statement_runs r WHERE r.period_end=v_end) THEN
  v_result:=jsonb_build_object('success',true,'skipped','statements_not_ready','period_end',v_end);
  UPDATE public.agent_weekly_statement_runs SET last_result=v_result WHERE period_end=v_end;
  RETURN v_result;
 END IF;
 IF EXISTS(SELECT FROM public.weekly_accounting_payout_pauses p WHERE p.period_end=v_end AND p.phase<>'released' AND p.expires_at>v_now) THEN
  v_result:=jsonb_build_object('success',true,'skipped','payout_paused','period_end',v_end);
  UPDATE public.agent_weekly_statement_runs SET last_result=v_result WHERE period_end=v_end;
  RETURN v_result;
 END IF;
 v_week:=to_char(v_start AT TIME ZONE 'America/Chicago','Mon FMDD')||' To '
  ||to_char((v_end-interval '1 day') AT TIME ZONE 'America/Chicago','Mon FMDD, YYYY');
 FOR rec IN SELECT st.agent_user_id,st.club_id FROM smarter_private.weekly_agent_statements st
  WHERE st.period_end=v_end ORDER BY st.club_id,st.agent_user_id LOOP
  IF EXISTS(SELECT FROM public.agent_weekly_statement_deliveries d WHERE d.agent_user_id=rec.agent_user_id
   AND d.club_id=rec.club_id AND d.period_end=v_end) THEN v_already:=v_already+1; CONTINUE; END IF;
  BEGIN
   b:=public.fn_agent_weekly_statement_build(rec.agent_user_id,rec.club_id,v_end);
   SELECT c.owner_id INTO v_sender FROM public.clubs c WHERE c.id=rec.club_id;
   -- Every agent at every level gets a statement every week, a zero week included
   -- (owner, 2026-12-31). The club owner reads the club's own statement instead.
   IF b IS NULL OR (b->>'is_club_owner')::boolean
    OR v_sender IS NULL OR v_sender=rec.agent_user_id THEN v_skipped:=v_skipped+1; CONTINUE; END IF;
   SELECT p.id INTO v_page FROM public.social_pages p WHERE p.linked_entity_type='club' AND p.linked_entity_id=rec.club_id::text ORDER BY p.id LIMIT 1;
   -- Same private conversation as the agent's Monday invoice from this club.
   v_conv:=smarter_private.private_accounting_conversation(rec.club_id,'club',rec.club_id,v_sender,rec.agent_user_id,b->'club'->>'name',v_page);
   v_head:=public.fn_agent_statement_headline(b);
   v_body:='Weekly Statement · '||(b->'club'->>'name')||E'\n'||'Week Of '||v_week||E'\n'||v_head
    ||CASE WHEN b->'bottom_line'->>'number' IS NOT NULL THEN E'\n'||CASE WHEN b->'bottom_line'->>'document'='invoice' THEN 'Invoice ' ELSE 'Receipt ' END
      ||(b->'bottom_line'->>'number') ELSE '' END
    ||E'\nTotal Rake: '||to_char(coalesce((b->'totals'->>'total_rake')::numeric,0),'FM999,999,999,990.00')
    ||E'\nYour Rakeback: '||to_char(coalesce((b->'totals'->>'rakeback_earned')::numeric,0),'FM999,999,999,990.00')
    ||E'\nPlayers Rakeback Paid: '||to_char(coalesce((b->'totals'->>'players_rakeback_paid')::numeric,0),'FM999,999,999,990.00')
    ||E'\nNet You Keep: '||to_char(coalesce((b->'totals'->>'net_kept')::numeric,0),'FM999,999,999,990.00');
   v_meta:=jsonb_build_object('kind','agent_weekly_statement','version',1,'club_id',rec.club_id,'club_name',b->'club'->>'name',
    'agent_user_id',rec.agent_user_id,'period_start',v_start,'period_end',v_end,'headline',v_head);
   INSERT INTO public.social_messages(conversation_id,sender_id,content,message_type,media_metadata)
    VALUES(v_conv,v_sender,v_body,'text',v_meta) RETURNING id INTO v_msg;
   UPDATE public.social_conversations SET last_message_at=now(),last_message_preview=left(v_body,100),updated_at=now() WHERE id=v_conv;
   v_meta:=v_meta||jsonb_build_object('conversation_id',v_conv,'conversationId',v_conv,'message_id',v_msg);
   -- A week with nothing in it is delivered quietly: the statement is there to
   -- read, with no alert, no push and no red count (owner, 2026-12-31).
   v_note:=NULL;
   IF (b->>'has_activity')::boolean THEN
    INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata)
     VALUES(rec.agent_user_id,'agent_weekly_statement','Weekly Statement · '||(b->'club'->>'name'),v_head||' · Week Of '||v_week,
      v_meta,false,'/hub/messenger?conversation='||v_conv::text,v_meta) RETURNING id INTO v_note;
   ELSE
    INSERT INTO public.social_message_reads(message_id,user_id,read_at) VALUES(v_msg,rec.agent_user_id,now()) ON CONFLICT(message_id,user_id) DO NOTHING;
    v_quiet:=v_quiet+1;
   END IF;
   INSERT INTO public.agent_weekly_statement_deliveries(agent_user_id,club_id,period_start,period_end,conversation_id,message_id,notification_id,bottom_line)
    VALUES(rec.agent_user_id,rec.club_id,v_start,v_end,v_conv,v_msg,v_note,b->'bottom_line');
   v_sent:=v_sent+1;
  EXCEPTION WHEN OTHERS THEN
   v_failed:=v_failed+1;
   v_errors:=v_errors||jsonb_build_array(jsonb_build_object('agent_user_id',rec.agent_user_id,'club_id',rec.club_id,'error',left(SQLERRM,300)));
  END;
 END LOOP;
 v_result:=jsonb_build_object('success',true,'period_start',v_start,'period_end',v_end,'sent',v_sent,'sent_quietly',v_quiet,'already_sent',v_already,
  'skipped',v_skipped,'failed',v_failed,'errors',v_errors);
 UPDATE public.agent_weekly_statement_runs SET last_result=v_result,
  completed_at=CASE WHEN v_failed=0 THEN coalesce(completed_at,v_now) END WHERE period_end=v_end;
 RETURN v_result;
END $function$;

DO $$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['public.fn_accounting_payer_authority(uuid,uuid)','public.fn_accounting_correct_received_payment(uuid,uuid,uuid,uuid,numeric,numeric,numeric,text)','public.fn_accounting_report_payment(uuid,uuid,uuid,numeric,text)','public.fn_accounting_answer_payment_report(uuid,uuid,uuid)'] LOOP
  IF has_function_privilege('authenticated',f,'EXECUTE') OR has_function_privilege('anon',f,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected grant on %',f; END IF;
 END LOOP;
 IF (SELECT coalesce(sum(amount),0) FROM public.accounting_received_payments)<>(SELECT coalesce(sum(amount),0) FROM smarter_private.invoice_receipts) THEN RAISE EXCEPTION 'Receipts do not add up'; END IF;
END $$;
COMMIT;
