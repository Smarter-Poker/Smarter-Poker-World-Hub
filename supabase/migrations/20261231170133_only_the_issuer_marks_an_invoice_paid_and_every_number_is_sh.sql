-- Tier 3. Owner, 2026-12-31: "CLUBS CAN NOT MARK THERE INVOICES AS PAID, THAT SHOULD ONLY EVER COME
-- FROM THE UNION ... THAT COMES FROM THE ACCOUNT WHO ISSUES IT ONLY", every club gets a full breakdown
-- from the union, and every super agent, agent and sub agent gets one for themselves and their downline.
--
-- Why it was wrong: every payment door asked fn_accounting_receiving_authority, which answers "who is
-- the money coming to", not "who issued this". On a week the union owed the club, the club could mark the
-- union's invoice paid; an upline agent could mark the club's bill to their sub agent paid.
-- fn_accounting_issuer_authority is now the only answer to "may this person mark it paid". The receiving
-- predicate is unchanged and still decides who may READ, and who may elect to carry a small balance.
-- No receipt, balance or issued document is changed. Bodies below are the installed ones plus these edits.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF to_regprocedure('public.fn_accounting_issuer_authority(uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'fn_accounting_issuer_authority already exists'; END IF;
 IF md5(pg_get_functiondef('public.ca_union_set_statement_paid(uuid,boolean,numeric,text)'::regprocedure)) IS DISTINCT FROM '35a3b2c7edacd51550fde5b1d46ebda4' THEN RAISE EXCEPTION 'Unexpected predecessor: ca_union_set_statement_paid'; END IF;
 IF md5(pg_get_functiondef('public.ca_union_statement_payment_actions(uuid)'::regprocedure)) IS DISTINCT FROM 'fd7cc7da0e3270450d6c46de707d5929' THEN RAISE EXCEPTION 'Unexpected predecessor: ca_union_statement_payment_actions'; END IF;
 IF md5(pg_get_functiondef('public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)'::regprocedure)) IS DISTINCT FROM '64f08f96eeb3aa4508e86442fefc7823' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_accounting_record_received_payment'; END IF;
 IF md5(pg_get_functiondef('public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz)'::regprocedure)) IS DISTINCT FROM 'e680b00705c857b28080707a60b97059' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_agent_weekly_statement_build'; END IF;
 IF md5(pg_get_functiondef('public.fn_deliver_agent_weekly_statements(timestamptz)'::regprocedure)) IS DISTINCT FROM 'b84c40ef6777baf384ec82dfb5ecd4bc' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_deliver_agent_weekly_statements'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_invoice_payment_status(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '6f59dd9bcd97d5784573e31b2d6ae153' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_invoice_payment_status'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '565f7e759d7a301be1ba7bd0a47623ae' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_invoice_row'; END IF;
 IF md5(pg_get_functiondef('public.fn_messenger_receivables(uuid,uuid,timestamptz)'::regprocedure)) IS DISTINCT FROM '6bd8e633e231ca1c176bd1c94b04033e' THEN RAISE EXCEPTION 'Unexpected predecessor: fn_messenger_receivables'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_accounting_issuer_authority(p_user uuid,p_invoice uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
 SELECT p_user IS NOT NULL AND EXISTS(
  SELECT FROM public.settlement_invoices i
  WHERE i.id=p_invoice AND (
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
$$;
REVOKE ALL ON FUNCTION public.fn_accounting_issuer_authority(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_accounting_issuer_authority(uuid,uuid) TO service_role;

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
$function$;

CREATE OR REPLACE FUNCTION public.ca_union_statement_payment_actions(p_invoice_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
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
     AND public.fn_accounting_issuer_authority(auth.uid(),i.id)
 ),'{"receive":false,"reopen":false}'::jsonb)
$function$;

CREATE OR REPLACE FUNCTION public.fn_accounting_record_received_payment(p_user uuid, p_invoice uuid, p_operation uuid, p_amount numeric, p_expected_remaining numeric, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE;
 prior public.accounting_received_payments%ROWTYPE; owed numeric; paid numeric; remaining numeric; result jsonb; agent_id uuid;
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
 IF NOT FOUND THEN SELECT * INTO prior FROM public.accounting_received_payments WHERE invoice_id=p_invoice AND reference=btrim(p_reference); END IF;
 IF prior.operation_id IS NOT NULL THEN
  IF prior.invoice_id<>p_invoice OR prior.actor_id<>p_user OR prior.amount<>p_amount OR prior.reference<>btrim(p_reference)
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
 INSERT INTO public.accounting_received_payments VALUES(p_operation,p_invoice,p_user,p_amount,btrim(p_reference),now(),result);
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_agent_weekly_statement_build(p_agent uuid, p_club uuid, p_period_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE s jsonb; v_self jsonb; v_start timestamptz; v_club text; v_owner uuid; v_name text; v_rate numeric;
 v_lines jsonb; v_bill_id uuid; v_bill jsonb; v_receipts jsonb; v_receipts_total numeric; v_players_paid numeric;
 v_payer text; v_payer_kind text; v_bottom jsonb; v_totals jsonb;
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
  'lines',v_lines,'totals',v_totals,'bill',v_bill,'wallet_receipts',v_receipts,'bottom_line',v_bottom,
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
 v_week text; v_sent int:=0; v_skipped int:=0; v_failed int:=0; v_already int:=0; v_errors jsonb:='[]'::jsonb;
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
   INSERT INTO public.notifications(user_id,type,title,message,data,read,action_url,metadata)
    VALUES(rec.agent_user_id,'agent_weekly_statement','Weekly Statement · '||(b->'club'->>'name'),v_head||' · Week Of '||v_week,
     v_meta,false,'/hub/messenger?conversation='||v_conv::text,v_meta) RETURNING id INTO v_note;
   INSERT INTO public.agent_weekly_statement_deliveries(agent_user_id,club_id,period_start,period_end,conversation_id,message_id,notification_id,bottom_line)
    VALUES(rec.agent_user_id,rec.club_id,v_start,v_end,v_conv,v_msg,v_note,b->'bottom_line');
   v_sent:=v_sent+1;
  EXCEPTION WHEN OTHERS THEN
   v_failed:=v_failed+1;
   v_errors:=v_errors||jsonb_build_array(jsonb_build_object('agent_user_id',rec.agent_user_id,'club_id',rec.club_id,'error',left(SQLERRM,300)));
  END;
 END LOOP;
 v_result:=jsonb_build_object('success',true,'period_start',v_start,'period_end',v_end,'sent',v_sent,'already_sent',v_already,
  'skipped',v_skipped,'failed',v_failed,'errors',v_errors);
 UPDATE public.agent_weekly_statement_runs SET last_result=v_result,
  completed_at=CASE WHEN v_failed=0 THEN coalesce(completed_at,v_now) END WHERE period_end=v_end;
 RETURN v_result;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_messenger_invoice_payment_status(p_user uuid, p_invoice uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE inv public.settlement_invoices%ROWTYPE; bill public.credit_invoices%ROWTYPE; owed numeric; paid numeric;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF NOT public.fn_accounting_receiving_authority(p_user,p_invoice) AND NOT public.fn_accounting_issuer_authority(p_user,p_invoice) AND NOT EXISTS(
 SELECT FROM public.accounting_invoice_deliveries d WHERE d.invoice_id=p_invoice AND d.recipient_id=p_user
 AND public.fn_messenger_message_visible_to(d.message_id,p_user)
 AND NOT EXISTS(SELECT FROM public.messenger_hidden_messages h WHERE h.user_id=p_user AND h.message_id=d.message_id))
 THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT inv FROM public.settlement_invoices WHERE id=p_invoice;
 IF inv.invoice_type='union_weekly_superseded' THEN
  RETURN jsonb_build_object('success',true,'payable',false,'superseded',true,
   'replacement',(SELECT s.invoice_number FROM smarter_private.union_promo_revisions q JOIN public.settlement_invoices s ON s.id=q.replacement_id WHERE q.original_id=inv.id));
 END IF;
 SELECT * INTO bill FROM public.credit_invoices WHERE id=inv.source_credit_invoice_id;
 IF bill.id IS NOT NULL THEN owed:=bill.debt_owed;paid:=bill.amount_paid;
 ELSIF inv.invoice_type='union_weekly_squareup' THEN
 owed:=greatest(round(abs(inv.net_amount)-coalesce((SELECT sum(c.net_amount) FROM public.settlement_invoices c WHERE c.adjusts_invoice_id=inv.id AND c.invoice_type='union_weekly_credit_note' AND c.status IS DISTINCT FROM 'cancelled'),0),2),0);
 paid:=coalesce((inv.breakdown->>'paid_total')::numeric,0)+(SELECT coalesce(sum(r.amount),0) FROM public.accounting_received_payments r WHERE r.invoice_id=inv.id);
 ELSE RETURN jsonb_build_object('success',true,'payable',false); END IF;
 RETURN jsonb_build_object('success',true,'payable',true,'owed',owed,'paid',paid,'remaining',greatest(owed-paid,0),
 'status',CASE WHEN inv.status='cancelled' OR bill.status='void' THEN 'cancelled' WHEN inv.status='disputed' OR bill.status='disputed' THEN 'disputed' WHEN paid>=owed THEN 'paid' WHEN paid>0 THEN 'partial' ELSE 'unpaid' END,
 'invoice',public.fn_messenger_invoice_row(p_user,p_invoice));
END $function$;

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
  'can_carry',coalesce(inv.invoice_type='union_weekly_squareup' AND inv.breakdown->>'direction'='union owes club'
    AND inv.breakdown#>>'{weekly_collection,version}'='1' AND (inv.breakdown->>'period_end')::timestamptz=public.fn_union_week_start(now())
    AND inv.status IN ('generated','pending','overdue') AND v_remaining>0 AND v_remaining<=100
    AND public.fn_accounting_receiving_authority(p_user,inv.id)
    AND NOT EXISTS(SELECT FROM public.settlement_invoices adj WHERE adj.adjusts_invoice_id=inv.id),false),
  'carried', (SELECT carry FROM smarter_private.union_promo_statement_credits WHERE invoice_id=inv.id),
  'can_mark_paid',v_remaining>0 AND v_status NOT IN('paid','cancelled','disputed') AND public.fn_accounting_issuer_authority(p_user,inv.id),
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
 'receipts',(SELECT coalesce(jsonb_agg(jsonb_build_object('amount',r.amount,'reference',r.reference,'received_at',r.received_at) ORDER BY r.received_at),'[]'::jsonb) FROM public.accounting_received_payments r WHERE r.invoice_id=i.id)) ORDER BY i.club_name,i.agent_name,i.id) FROM selected i),'[]'::jsonb)) INTO result;
 RETURN result;
END $function$;

DO $$ BEGIN
 IF has_function_privilege('authenticated','public.fn_accounting_issuer_authority(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_accounting_record_received_payment(uuid,uuid,uuid,numeric,numeric,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected payment authority grants'; END IF;
END $$;
COMMIT;
