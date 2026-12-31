-- The rest of the installed world that 20261231194028 builds on: exact production bodies.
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
 FROM cand c JOIN public.accounting_received_payments rp ON rp.invoice_id=c.id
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
END $function$
;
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
    'key',x.receipt_key,'invoice_id',x.invoice_id,'number',coalesce(x.invoice_number,x.inv->>'number'),
    'title',x.inv->>'title','kind',x.inv->>'kind','payer_name',x.inv->>'payer_name','payee_name',x.inv->>'payee_name',
    'amount',x.amount,'by_name',x.by_name,'received_at',x.received_at,'reference',x.reference,
    'club_id',x.club_id,'club_name',x.inv->>'club_name','period_start',x.inv->'period_start','period_end',x.inv->'period_end',
    'invoice_status',x.inv->>'status') ORDER BY x.n),'[]'::jsonb) FROM shown x),
  EXISTS(SELECT FROM page WHERE page.n>p_limit),
  (SELECT jsonb_build_object('before_at',page.received_at,'before_key',page.receipt_key) FROM page WHERE page.n=p_limit)
 INTO v_count,v_rows,v_more,v_cursor;
 RETURN jsonb_build_object('success',true,'rows',v_rows,'total_count',v_count,'next_cursor',CASE WHEN v_more THEN v_cursor END);
END $function$
;
CREATE OR REPLACE FUNCTION public.fn_union_balance_board(p_user uuid, p_union uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_out jsonb; v_name text; v_clubs jsonb; v_owed numeric; v_owes numeric; v_sum_owed numeric; v_sum_owes numeric;
 v_unassigned constant uuid:='00000000-0000-0000-0000-000000000000';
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
     FROM rc WHERE rc.club_id=cs.club_id ORDER BY rc.received_at DESC,rc.receipt_key DESC LIMIT 1) AS last_payment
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
   'paid_last_14_days',per.paid_14,'last_payment',per.last_payment)
  ORDER BY (per.open_count=0),abs(per.owes_union-per.union_owes) DESC,per.club_name),'[]'::jsonb),
  coalesce(sum(per.owes_union),0),coalesce(sum(per.union_owes),0)
 INTO v_clubs,v_sum_owed,v_sum_owes FROM per;
 RETURN jsonb_build_object('success',true,'as_of',now(),
  'union',jsonb_build_object('id',p_union,'name',v_name),
  'clubs',v_clubs,
  'totals',jsonb_build_object('owed_to_union',v_owed,'union_owes',v_owes,'net',v_owed-v_owes,
   'open_count',jsonb_array_length(coalesce(v_out->'owed_to_club','[]'::jsonb))+jsonb_array_length(coalesce(v_out->'club_owes','[]'::jsonb)),
   'overdue_count',(SELECT coalesce(sum((c->>'overdue_count')::int),0) FROM jsonb_array_elements(v_clubs) c),
   'paid_last_14_days',(SELECT coalesce(sum((c->>'paid_last_14_days')::numeric),0) FROM jsonb_array_elements(v_clubs) c),
   'club_count',jsonb_array_length(v_clubs),
   'reconciled',v_sum_owed=v_owed AND v_sum_owes=v_owes));
END $function$
;

