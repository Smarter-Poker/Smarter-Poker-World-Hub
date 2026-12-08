-- 20261202232200_invoice_outstanding_reader_and_one_tap_mark_paid.sql
-- TIER 3: readable invoice rows, an all-weeks outstanding list and one-tap
-- Mark as Paid inside Messenger. Marking paid records an external payment
-- receipt only (accounting_received_payments): no chips move and no credit
-- limit changes. The receiver of the money confirms it:
--   * club owes union          -> union owner (overseer) confirms
--   * union owes club          -> that club's owner, co-owner or admin confirms (new)
--   * agent wallet top-up bill -> club owner, co-owner, admin or parent agent
-- Every write still goes through fn_accounting_record_received_payment, which
-- rechecks authority under lock, is idempotent by operation id and refuses a
-- stale balance (40001).
BEGIN;

DO $$ BEGIN
 IF to_regclass('public.accounting_received_payments') IS NULL THEN RAISE EXCEPTION 'Payment receipt storage missing'; END IF;
 IF md5(pg_get_functiondef('public.fn_accounting_receiving_authority(uuid,uuid)'::regprocedure))<>'50f323deef58647369e8b3f4d6bdc22e'
 OR md5(pg_get_functiondef('public.fn_messenger_invoice_payment_status(uuid,uuid)'::regprocedure))<>'762d2b20861b3ad3e4433fb7b93427e9'
 THEN RAISE EXCEPTION 'Invoice payment source changed; review before installation'; END IF;
END $$;

-- 1. Receiving authority: a club receiving a union payment confirms it.
CREATE OR REPLACE FUNCTION public.fn_accounting_receiving_authority(p_user uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT FROM public.settlement_invoices i
  WHERE i.id=p_invoice AND (
   (i.invoice_type='union_weekly_squareup' AND public.fn_is_union_overseer((i.breakdown->>'union_id')::uuid,p_user))
   OR (i.invoice_type='union_weekly_squareup' AND i.breakdown->>'direction'='union owes club' AND EXISTS(
    SELECT FROM public.club_members m WHERE m.club_id=i.club_id AND m.user_id=p_user
     AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin')))
   OR (i.source_credit_invoice_id IS NOT NULL AND EXISTS(
    SELECT FROM public.credit_invoices ci JOIN public.agents a ON a.id=ci.agent_id
    WHERE ci.id=i.source_credit_invoice_id AND a.club_id=i.club_id AND (
     EXISTS(SELECT FROM public.club_members m WHERE m.club_id=a.club_id AND m.user_id=p_user
      AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'))
     OR EXISTS(SELECT FROM public.agents parent WHERE parent.id=a.parent_agent_id AND parent.club_id=a.club_id
      AND parent.user_id=p_user AND parent.status='active' AND parent.role IN('super_agent','agent'))
    )
   ))
  )
 )
$$;
REVOKE ALL ON FUNCTION public.fn_accounting_receiving_authority(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_receiving_authority(uuid,uuid) TO service_role;

-- 2. One plain-language row per payable invoice: who owes whom, for what,
-- which week, when due, live balance. Same owed/paid arithmetic as the writer.
CREATE FUNCTION public.fn_messenger_invoice_row(p_user uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE;
 v_owed numeric; v_paid numeric; v_remaining numeric; v_status text; v_payer text; v_payee text; v_purpose text;
 v_details jsonb:='[]'::jsonb; v_receipts jsonb; v_club text; v_union text; v_agent text;
 v_start timestamptz; v_end timestamptz; v_due timestamptz; v_paid_at timestamptz; v_kind text; v_direction text;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 SELECT * INTO inv FROM public.settlement_invoices WHERE id=p_invoice;
 IF inv.id IS NULL THEN RETURN NULL; END IF;
 SELECT * INTO bill FROM public.credit_invoices WHERE id=inv.source_credit_invoice_id;
 SELECT c.name INTO v_club FROM public.clubs c WHERE c.id=inv.club_id;
 v_receipts:=coalesce((SELECT jsonb_agg(x.r ORDER BY x.at) FROM (
   SELECT rp.received_at at,jsonb_build_object('amount',rp.amount,'reference',rp.reference,'received_at',rp.received_at,
    'by_name',coalesce(nullif(btrim(pr.display_name),''),pr.username)) r
   FROM public.accounting_received_payments rp LEFT JOIN public.profiles pr ON pr.id=rp.actor_id WHERE rp.invoice_id=inv.id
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
  v_paid_at:=coalesce((SELECT max(rp.received_at) FROM public.accounting_received_payments rp WHERE rp.invoice_id=inv.id),
   (inv.breakdown->>'paid_at')::timestamptz,CASE WHEN inv.status='paid' THEN inv.updated_at END);
  v_status:=CASE WHEN inv.status='cancelled' THEN 'cancelled' WHEN inv.status='disputed' THEN 'disputed' END;
 ELSE RETURN NULL; END IF;
 v_remaining:=greatest(coalesce(v_owed,0)-coalesce(v_paid,0),0);
 v_status:=coalesce(v_status,CASE WHEN v_paid>=v_owed THEN 'paid' WHEN v_due IS NOT NULL AND v_due<now() THEN 'overdue'
  WHEN v_paid>0 THEN 'partial' ELSE 'unpaid' END);
 RETURN jsonb_build_object('id',inv.id,'number',inv.invoice_number,'kind',v_kind,
  'title',CASE WHEN v_kind='credit' THEN 'Agent Wallet Top-Up' ELSE 'Weekly Union Settlement' END,
  'payer_name',v_payer,'payee_name',v_payee,'purpose',v_purpose,'details',v_details,
  'period_start',v_start,'period_end',v_end,'due_at',v_due,
  'owed',v_owed,'paid',v_paid,'remaining',v_remaining,'status',v_status,'nothing_owed',coalesce(v_owed,0)=0,
  'can_mark_paid',v_remaining>0 AND v_status NOT IN('paid','cancelled','disputed') AND public.fn_accounting_receiving_authority(p_user,inv.id),
  'paid_at',CASE WHEN v_status='paid' THEN v_paid_at END,
  'receipts',v_receipts,'club_id',inv.club_id,'club_name',v_club);
END $$;
REVOKE ALL ON FUNCTION public.fn_messenger_invoice_row(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_messenger_invoice_row(uuid,uuid) TO service_role;

-- 3. The invoice card's live status also returns the readable row (additive).
CREATE OR REPLACE FUNCTION public.fn_messenger_invoice_payment_status(p_user uuid,p_invoice uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE; owed numeric; paid numeric;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF NOT public.fn_accounting_receiving_authority(p_user,p_invoice) AND NOT EXISTS(
 SELECT FROM public.accounting_invoice_deliveries d WHERE d.invoice_id=p_invoice AND d.recipient_id=p_user
 AND public.fn_messenger_message_visible_to(d.message_id,p_user)
 AND NOT EXISTS(SELECT FROM public.messenger_hidden_messages h WHERE h.user_id=p_user AND h.message_id=d.message_id))
 THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT inv FROM public.settlement_invoices WHERE id=p_invoice;
 SELECT * INTO bill FROM public.credit_invoices WHERE id=inv.source_credit_invoice_id;
 IF bill.id IS NOT NULL THEN owed:=bill.debt_owed;paid:=bill.amount_paid;
 ELSIF inv.invoice_type='union_weekly_squareup' THEN
 owed:=greatest(round(abs(inv.net_amount)-coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=inv.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0);
 paid:=coalesce((inv.breakdown->>'paid_total')::numeric,0)+(SELECT coalesce(sum(r.amount),0) FROM public.accounting_received_payments r WHERE r.invoice_id=inv.id);
 ELSE RETURN jsonb_build_object('success',true,'payable',false); END IF;
 RETURN jsonb_build_object('success',true,'payable',true,'owed',owed,'paid',paid,'remaining',greatest(owed-paid,0),
 'status',CASE WHEN inv.status='cancelled' OR bill.status='void' THEN 'cancelled' WHEN inv.status='disputed' OR bill.status='disputed' THEN 'disputed' WHEN paid>=owed THEN 'paid' WHEN paid>0 THEN 'partial' ELSE 'unpaid' END,
 'invoice',public.fn_messenger_invoice_row(p_user,p_invoice));
END $$;
REVOKE ALL ON FUNCTION public.fn_messenger_invoice_payment_status(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_messenger_invoice_payment_status(uuid,uuid) TO service_role;

-- 4. Every open invoice for one Messenger workspace, all weeks, oldest due
-- first, split by which way the money flows for that workspace.
CREATE FUNCTION public.fn_messenger_outstanding_invoices(p_user uuid,p_club uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE v_is_union boolean; v_overseer boolean; v_manager boolean; v_name text; v_result jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_club IS NULL THEN RAISE EXCEPTION 'Club required' USING ERRCODE='22023'; END IF;
 v_is_union:=EXISTS(SELECT FROM public.unions u WHERE u.id=p_club);
 v_overseer:=v_is_union AND public.fn_is_union_overseer(p_club,p_user);
 v_manager:=EXISTS(SELECT FROM public.club_members m WHERE m.club_id=p_club AND m.user_id=p_user
  AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'));
 SELECT coalesce(c.name,u.name) INTO v_name FROM (SELECT p_club AS id) x
  LEFT JOIN public.clubs c ON c.id=x.id LEFT JOIN public.unions u ON u.id=x.id;
 WITH cand AS (
  SELECT i.id,
   CASE WHEN i.source_credit_invoice_id IS NOT NULL THEN 'owed_to_club'
    WHEN (i.breakdown->>'union_id')::uuid=p_club THEN CASE WHEN i.breakdown->>'direction'='union owes club' THEN 'club_owes' ELSE 'owed_to_club' END
    ELSE CASE WHEN i.breakdown->>'direction'='union owes club' THEN 'owed_to_club' ELSE 'club_owes' END END AS side
  FROM public.settlement_invoices i LEFT JOIN public.credit_invoices ci ON ci.id=i.source_credit_invoice_id
  WHERE i.status IS DISTINCT FROM 'cancelled' AND (
   (i.source_credit_invoice_id IS NOT NULL AND i.club_id=p_club
    AND (ci.status IN('pending','partial','overdue') OR (ci.status='paid' AND ci.paid_at>=now()-interval '14 days'))
    AND public.fn_accounting_receiving_authority(p_user,i.id))
   OR (i.invoice_type='union_weekly_squareup' AND v_overseer AND (i.breakdown->>'union_id')::uuid=p_club
    AND (i.status IS DISTINCT FROM 'paid' OR i.updated_at>=now()-interval '14 days'))
   OR (i.invoice_type='union_weekly_squareup' AND v_manager AND NOT v_is_union AND i.club_id=p_club
    AND (i.status IS DISTINCT FROM 'paid' OR i.updated_at>=now()-interval '14 days'))
  )
 ), built AS (
  SELECT cand.side,public.fn_messenger_invoice_row(p_user,cand.id) AS r FROM cand
 ), live AS (
  SELECT b.side,b.r,(b.r->>'remaining')::numeric AS rem,b.r->>'status' AS st,(b.r->>'due_at')::timestamptz AS due,
   (b.r->>'period_end')::timestamptz AS week_end,(b.r->>'paid_at')::timestamptz AS settled_at
  FROM built b WHERE b.r IS NOT NULL
 ), unsettled AS (
  SELECT * FROM live WHERE live.rem>0 AND live.st NOT IN('paid','cancelled')
 )
 SELECT jsonb_build_object('success',true,
  'club',jsonb_build_object('id',p_club,'name',v_name,'is_union',v_is_union),
  'owed_to_club',coalesce((SELECT jsonb_agg(u.r ORDER BY u.due NULLS LAST,u.week_end NULLS LAST,u.r->>'number') FROM unsettled u WHERE u.side='owed_to_club'),'[]'::jsonb),
  'club_owes',coalesce((SELECT jsonb_agg(u.r ORDER BY u.due NULLS LAST,u.week_end NULLS LAST,u.r->>'number') FROM unsettled u WHERE u.side='club_owes'),'[]'::jsonb),
  'recently_paid',coalesce((SELECT jsonb_agg(x.r ORDER BY x.settled_at DESC NULLS LAST) FROM (
    SELECT l.r,l.settled_at FROM live l WHERE l.st='paid' AND NOT (l.r->>'nothing_owed')::boolean
     AND (l.settled_at IS NULL OR l.settled_at>=now()-interval '14 days') ORDER BY l.settled_at DESC NULLS LAST LIMIT 20) x),'[]'::jsonb),
  'totals',jsonb_build_object(
   'owed_to_club',coalesce((SELECT sum(u.rem) FROM unsettled u WHERE u.side='owed_to_club'),0),
   'club_owes',coalesce((SELECT sum(u.rem) FROM unsettled u WHERE u.side='club_owes'),0)))
 INTO v_result;
 RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.fn_messenger_outstanding_invoices(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_messenger_outstanding_invoices(uuid,uuid) TO service_role;

-- 5. One-tap Mark as Paid: pays exactly the live remaining balance the user
-- saw. A changed balance is refused (40001); a retry with the same operation
-- ids returns the original receipts; the whole batch is atomic.
CREATE FUNCTION public.fn_accounting_mark_invoices_paid(p_user uuid,p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE v_item jsonb; v_batch jsonb:='[]'::jsonb; v_expected numeric;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 200
 THEN RAISE EXCEPTION 'Invalid payment batch' USING ERRCODE='22023'; END IF;
 FOR v_item IN SELECT x FROM jsonb_array_elements(p_items) x LOOP
  IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' OR jsonb_typeof(v_item->'expected_remaining') IS DISTINCT FROM 'number'
  OR coalesce(v_item->>'invoice_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR coalesce(v_item->>'operation_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  THEN RAISE EXCEPTION 'Invalid payment item' USING ERRCODE='22023'; END IF;
  v_expected:=(v_item->>'expected_remaining')::numeric;
  IF v_expected<=0 OR v_expected<>round(v_expected,2) THEN RAISE EXCEPTION 'Invalid payment item' USING ERRCODE='22023'; END IF;
  v_batch:=v_batch||jsonb_build_array(jsonb_build_object('invoice_id',v_item->>'invoice_id','operation_id',v_item->>'operation_id',
   'amount',v_expected,'expected_remaining',v_expected,'reference','Marked Paid In Messenger'));
 END LOOP;
 IF (SELECT count(DISTINCT lower(x->>'operation_id')) FROM jsonb_array_elements(v_batch) x)<>jsonb_array_length(v_batch)
 THEN RAISE EXCEPTION 'Duplicate operation in batch' USING ERRCODE='22023'; END IF;
 RETURN public.fn_accounting_record_received_batch(p_user,v_batch);
END $$;
REVOKE ALL ON FUNCTION public.fn_accounting_mark_invoices_paid(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_mark_invoices_paid(uuid,jsonb) TO service_role;

DO $$ BEGIN
 IF has_function_privilege('authenticated','public.fn_accounting_mark_invoices_paid(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('anon','public.fn_accounting_mark_invoices_paid(uuid,jsonb)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_messenger_outstanding_invoices(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_messenger_invoice_row(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_accounting_receiving_authority(uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.fn_accounting_mark_invoices_paid(uuid,jsonb)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.fn_messenger_outstanding_invoices(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Invoice payment grant assertion failed'; END IF;
END $$;

COMMIT;
-- ROLLBACK: receipts are financial evidence and are never deleted. To back out,
-- revoke the new entry points and restore the prior authority and status bodies
-- from 20261117190700_accounting_received_payments.sql.
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.fn_accounting_mark_invoices_paid(uuid,jsonb) FROM service_role;
-- REVOKE EXECUTE ON FUNCTION public.fn_messenger_outstanding_invoices(uuid,uuid) FROM service_role;
-- DROP FUNCTION public.fn_accounting_mark_invoices_paid(uuid,jsonb);
-- DROP FUNCTION public.fn_messenger_outstanding_invoices(uuid,uuid);
-- (re-run the fn_accounting_receiving_authority and
--  fn_messenger_invoice_payment_status sections of 20261117190700, then)
-- DROP FUNCTION public.fn_messenger_invoice_row(uuid,uuid);
-- COMMIT;
