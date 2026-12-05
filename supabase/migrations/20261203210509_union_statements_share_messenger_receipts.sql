-- Tier 3. The Statement Board and Messenger acknowledge external payments
-- through one locked immutable receipt writer. No invoice or wallet backfill.
BEGIN;
DO $$ BEGIN
 IF md5(pg_get_functiondef('public.ca_union_set_statement_paid(uuid,boolean,numeric,text)'::regprocedure))<>'6757f25eb339e15002c8cf378f181c8e'
 OR md5(pg_get_functiondef('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure))<>'1e4aa528822039c496d0429265ab0431'
 THEN RAISE EXCEPTION 'Unexpected statement payment predecessor'; END IF;
END $$;
-- Ordinary clients have no EXECUTE grant on this core. A SECURITY DEFINER
-- compatibility caller can only supply its own authenticated subject.
DO $core$
DECLARE source text := pg_get_functiondef('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure);
BEGIN
 EXECUTE replace(replace(source,$before$IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN$before$,$after$IF p_user IS NULL OR (NOT public.fn_caller_is_engine() AND auth.uid() IS DISTINCT FROM p_user) THEN$after$),$before$IF inv.invoice_type='union_weekly_squareup' THEN
  IF inv.status='cancelled' THEN RAISE EXCEPTION 'Invoice cancelled' USING ERRCODE='22023'; END IF;$before$,$after$IF inv.status='paid' OR bill.status='paid' THEN RAISE EXCEPTION 'Invoice changed. Reload before recording payment.' USING ERRCODE='40001'; END IF;
 IF inv.status IN ('cancelled','disputed') THEN RAISE EXCEPTION 'Invoice is not open for payment' USING ERRCODE='22023'; END IF;
 IF inv.invoice_type='union_weekly_squareup' THEN$after$);
END $core$;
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

  IF NOT public.fn_accounting_receiving_authority(v_uid, p_invoice_id) THEN
    RAISE EXCEPTION 'Only the receiving manager may record payment' USING ERRCODE='42501';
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
      WHERE invoice_id=p_invoice_id AND reference=btrim(p_note);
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
$function$
;
CREATE FUNCTION public.ca_union_statement_payment_actions(p_invoice_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
 SELECT coalesce((
   SELECT jsonb_build_object(
      'receive', i.status NOT IN ('paid','cancelled','disputed') AND balance.owed>balance.legacy_paid+balance.received,
      'reopen', i.status='paid' AND balance.legacy_paid>0 AND balance.owed=balance.legacy_paid AND balance.received=0
        AND EXISTS(SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.breakdown->'payments')='array'
          THEN i.breakdown->'payments' ELSE '[]'::jsonb END) entry WHERE (entry->>'amount')::numeric>0))
   FROM public.settlement_invoices i
   CROSS JOIN LATERAL (
      SELECT greatest(round(abs(i.net_amount) - coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c
          WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0) AS owed,
        coalesce((i.breakdown->>'paid_total')::numeric,0) AS legacy_paid,
        (SELECT coalesce(sum(r.amount),0) FROM public.accounting_received_payments r WHERE r.invoice_id=i.id) AS received
   ) balance
   WHERE i.id=p_invoice_id AND i.invoice_type='union_weekly_squareup'
     AND public.fn_accounting_receiving_authority(auth.uid(),i.id)
 ),'{"receive":false,"reopen":false}'::jsonb)
$$;
REVOKE ALL ON FUNCTION public.ca_union_statement_payment_actions(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ca_union_statement_payment_actions(uuid) TO authenticated;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)','execute')
 OR has_function_privilege('anon','public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)','execute')
 OR has_function_privilege('anon','public.ca_union_statement_payment_actions(uuid)','execute')
 OR NOT has_function_privilege('authenticated','public.ca_union_statement_payment_actions(uuid)','execute')
 THEN RAISE EXCEPTION 'Unexpected statement payment permissions'; END IF;
END $$;
DO $projection$
DECLARE source text := pg_get_functiondef('public.ca_union_statement_board(uuid,date,integer)'::regprocedure);
BEGIN
 IF md5(source)<>'87441deb01b0b79c2429f2e873b59747' THEN RAISE EXCEPTION 'Unexpected weekly reader predecessor'; END IF;
 source := replace(source,$old$i.breakdown->'weekly_player_results' AS weekly_player_results,$old$,$new$i.breakdown->'weekly_player_results' AS weekly_player_results,
           i.breakdown->'weekly_collection' AS weekly_collection,$new$);
 source := replace(source,$old$'weekly_player_results',b.weekly_player_results,$old$,$new$'weekly_player_results',b.weekly_player_results,
               'weekly_collection',b.weekly_collection,$new$);
 source := replace(source,$old$AND cn.invoice_type = 'union_weekly_credit_note') AS credit_notes,$old$,$new$AND cn.invoice_type = 'union_weekly_credit_note' AND ((i.breakdown->'weekly_collection'->>'version'='1') IS NOT TRUE OR cn.status IS DISTINCT FROM 'cancelled')) AS credit_notes,$new$);
 source := replace(source,$old$CASE WHEN i.id IS NOT NULL THEN public.fn_union_invoice_outstanding(i.id) END AS remaining_after_credits,$old$,$new$CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN greatest(round(abs(i.net_amount)-coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0) WHEN i.id IS NOT NULL THEN public.fn_union_invoice_outstanding(i.id) END AS remaining_after_credits,$new$);
 EXECUTE replace(source, 'SET search_path TO ''public''','SET search_path TO ''public'', ''extensions''');
END $projection$;
DO $projection$
DECLARE source text := pg_get_functiondef('public.ca_club_union_invoices(uuid,integer)'::regprocedure);
BEGIN
 IF md5(source)<>'fed55cf298a68537e3a484712345c429' THEN RAISE EXCEPTION 'Unexpected weekly reader predecessor'; END IF;
 source := replace(source,$old$'outstanding', round(GREATEST($old$,$new$'applied_credits', CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0) END,
             'outstanding', round(GREATEST($new$);
 source := replace(source,$old$abs(COALESCE(i.net_amount, 0))$old$,$new$abs(COALESCE(i.net_amount, 0)) - CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0) ELSE 0 END$new$);
 EXECUTE replace(source, 'SET search_path TO ''public''','SET search_path TO ''public'', ''extensions''');
END $projection$;
-- Refuse to install a partial transformation if a reader or writer changed shape.
DO $verify$
BEGIN
  IF EXISTS (
    SELECT FROM (VALUES
      ('public.ca_club_union_invoices(uuid,integer)', '1181f81a4fb6c212d87a6c0e3c3e770f'),
      ('public.ca_union_set_statement_paid(uuid,boolean,numeric,text)', '35a3b2c7edacd51550fde5b1d46ebda4'),
      ('public.ca_union_statement_board(uuid,date,integer)', '0bfa098e32db47c017d5f78ef495ecbc'),
      ('public.ca_union_statement_payment_actions(uuid)', 'fd7cc7da0e3270450d6c46de707d5929'),
      ('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)', '188a61f274e90e0034de548626019973')
    ) AS expected(signature, digest)
    WHERE md5(pg_get_functiondef(expected.signature::regprocedure)) IS DISTINCT FROM expected.digest
  ) THEN
    RAISE EXCEPTION 'Statement receipt implementation differs from its qualified definition';
  END IF;
END $verify$;
COMMIT;
-- Rollback as a new migration.
/*
BEGIN;
DO $projection$
DECLARE source text := pg_get_functiondef('public.ca_union_statement_board(uuid,date,integer)'::regprocedure);
BEGIN
 source := replace(source,$old$i.breakdown->'weekly_player_results' AS weekly_player_results,
           i.breakdown->'weekly_collection' AS weekly_collection,$old$,$new$i.breakdown->'weekly_player_results' AS weekly_player_results,$new$);
 source := replace(source,$old$'weekly_player_results',b.weekly_player_results,
               'weekly_collection',b.weekly_collection,$old$,$new$'weekly_player_results',b.weekly_player_results,$new$);
 source := replace(source,$old$AND cn.invoice_type = 'union_weekly_credit_note' AND ((i.breakdown->'weekly_collection'->>'version'='1') IS NOT TRUE OR cn.status IS DISTINCT FROM 'cancelled')) AS credit_notes,$old$,$new$AND cn.invoice_type = 'union_weekly_credit_note') AS credit_notes,$new$);
 source := replace(source,$old$CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN greatest(round(abs(i.net_amount)-coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0) WHEN i.id IS NOT NULL THEN public.fn_union_invoice_outstanding(i.id) END AS remaining_after_credits,$old$,$new$CASE WHEN i.id IS NOT NULL THEN public.fn_union_invoice_outstanding(i.id) END AS remaining_after_credits,$new$);
 EXECUTE replace(source, 'SET search_path TO ''public'', ''extensions''','SET search_path TO ''public''');
END $projection$;
DO $projection$
DECLARE source text := pg_get_functiondef('public.ca_club_union_invoices(uuid,integer)'::regprocedure);
BEGIN
 source := replace(source,$old$'applied_credits', CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0) END,
             'outstanding', round(GREATEST($old$,$new$'outstanding', round(GREATEST($new$);
 source := replace(source,$old$abs(COALESCE(i.net_amount, 0)) - CASE WHEN i.breakdown->'weekly_collection'->>'version'='1' THEN coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=i.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0) ELSE 0 END$old$,$new$abs(COALESCE(i.net_amount, 0))$new$);
 EXECUTE replace(source, 'SET search_path TO ''public'', ''extensions''','SET search_path TO ''public''');
END $projection$;
DROP FUNCTION public.ca_union_statement_payment_actions(uuid);
DO $core$
DECLARE source text := pg_get_functiondef('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure);
BEGIN
 EXECUTE replace(replace(source,$before$IF p_user IS NULL OR (NOT public.fn_caller_is_engine() AND auth.uid() IS DISTINCT FROM p_user) THEN$before$,$after$IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN$after$),$before$IF inv.status='paid' OR bill.status='paid' THEN RAISE EXCEPTION 'Invoice changed. Reload before recording payment.' USING ERRCODE='40001'; END IF;
 IF inv.status IN ('cancelled','disputed') THEN RAISE EXCEPTION 'Invoice is not open for payment' USING ERRCODE='22023'; END IF;
 IF inv.invoice_type='union_weekly_squareup' THEN$before$,$after$IF inv.invoice_type='union_weekly_squareup' THEN
  IF inv.status='cancelled' THEN RAISE EXCEPTION 'Invoice cancelled' USING ERRCODE='22023'; END IF;$after$);
END $core$;
CREATE OR REPLACE FUNCTION public.ca_union_set_statement_paid(p_invoice_id uuid, p_paid boolean DEFAULT true, p_amount numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid      uuid := auth.uid();
  v_inv      settlement_invoices%ROWTYPE;
  v_union    uuid;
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

  -- Authority follows the invoice issuer, never the club's later membership.
  v_union := NULLIF(v_inv.breakdown->>'union_id','')::uuid;
  IF v_union IS NULL OR NOT ca_can_oversee_union(v_union) THEN
    RAISE EXCEPTION 'not authorized for this union' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status = 'cancelled' THEN
    RAISE EXCEPTION 'this statement was cancelled' USING ERRCODE = '22023';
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

  IF p_paid THEN
    -- no amount given means "settled in full", which is the common case and
    -- should not require the caller to restate a number the row already holds
    v_add   := COALESCE(p_amount, GREATEST(v_owed - v_prev, 0));
    IF v_add <= 0 AND v_prev >= v_owed THEN
      RETURN jsonb_build_object(
        'success', true, 'already_settled', true,
        'invoice_id', p_invoice_id, 'status', v_inv.status,
        'paid_total', v_prev, 'owed', v_owed);
    END IF;
    v_total := round(v_prev + GREATEST(v_add, 0), 2);
    -- A short payment remains outstanding down to the last cent.
    v_status := CASE WHEN v_total >= v_owed THEN 'paid'
      WHEN v_inv.status = 'paid' THEN 'generated' ELSE v_inv.status END;
    v_payments := v_payments || jsonb_build_object(
      'amount', round(GREATEST(v_add, 0), 2),
      'at', now(),
      'by', v_uid,
      'note', NULLIF(btrim(COALESCE(p_note, '')), ''));
  ELSE
    -- reopening: mistakes get made, and a statement that can only ever move
    -- one way turns a misclick into a permanent falsehood in the record. The
    -- payment history is kept, with the reversal appended to it.
    v_total  := 0;
    v_status := 'generated';
    v_payments := v_payments || jsonb_build_object(
      'amount', 0, 'reversal', true, 'at', now(), 'by', v_uid,
      'note', NULLIF(btrim(COALESCE(p_note, '')), ''));
  END IF;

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
$function$
;
COMMIT;
*/
