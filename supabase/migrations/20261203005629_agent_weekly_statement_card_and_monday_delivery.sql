-- 20261203005629_agent_weekly_statement_card_and_monday_delivery.sql
-- TIER 3: one clear weekly statement for every agent, sent with the Monday
-- invoice. Read-only over the weekly close: every figure is read from what the
-- Monday run already stored, nothing is recomputed and no chips move.
--   * People, rake, player rakeback, commission, sends and net come from the
--     certified per-agent book smarter_private.weekly_agent_statements.
--   * "You Owe" is the agent's Monday credit bill (credit_invoices plus its
--     settlement_invoices document), with the same owed/paid/status arithmetic
--     as fn_messenger_invoice_row.
--   * "Owes You" is the Monday commission receipts paid into the agent wallet
--     (settlement_invoices category commission for that week).
-- Delivery posts one card per agent, club and week into the same private
-- accounting conversation the Monday invoice uses, plus a notification so it
-- pushes. It runs only after that week's statements exist, never inside the
-- 4 to 6 AM Chicago maintenance window: Monday 6:15 AM to 12:59 PM Chicago,
-- hourly. The weekly rakeback run itself is not touched.
BEGIN;

DO $$ BEGIN
 IF to_regclass('smarter_private.weekly_agent_statements') IS NULL
 OR to_regclass('smarter_private.weekly_agent_statement_runs') IS NULL
 OR to_regclass('public.credit_invoices') IS NULL OR to_regclass('public.settlement_invoices') IS NULL
 OR to_regclass('public.weekly_accounting_payout_pauses') IS NULL
 OR to_regprocedure('smarter_private.private_accounting_conversation(uuid,text,uuid,uuid,uuid,text,uuid)') IS NULL
 OR to_regprocedure('public.fn_union_week_start(timestamptz)') IS NULL
 OR to_regprocedure('public.fn_is_union_overseer(uuid,uuid)') IS NULL
 OR to_regprocedure('cron.schedule(text,text,text)') IS NULL
 THEN RAISE EXCEPTION 'Weekly statement sources missing'; END IF;
 -- The bottom line reuses the invoice row arithmetic; fail loudly if it moved.
 IF md5(pg_get_functiondef('public.fn_messenger_invoice_row(uuid,uuid)'::regprocedure))<>'02539c30c9268df81b9d4171b14f1d6a'
 THEN RAISE EXCEPTION 'Invoice row source changed; review before installation'; END IF;
 IF to_regclass('public.agent_weekly_statement_deliveries') IS NULL OR to_regclass('public.agent_weekly_statement_runs') IS NULL
 THEN RAISE EXCEPTION 'Agent weekly statement ledger (20261203005628) missing'; END IF;
 IF to_regprocedure('public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz)') IS NOT NULL
 THEN RAISE EXCEPTION 'Agent weekly statement already installed'; END IF;
END $$;

-- 1. Delivery window: Monday 6:15 AM to 12:59 PM Chicago, never 4 to 6 AM.
CREATE FUNCTION public.fn_agent_statement_window_open(p_now timestamptz)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT p_now IS NOT NULL
  AND extract(isodow FROM p_now AT TIME ZONE 'America/Chicago')=1
  AND (p_now AT TIME ZONE 'America/Chicago')::time>=time '06:15'
  AND (p_now AT TIME ZONE 'America/Chicago')::time<time '13:00'
  AND NOT ((p_now AT TIME ZONE 'America/Chicago')::time>=time '04:00' AND (p_now AT TIME ZONE 'America/Chicago')::time<time '06:00')
$$;
REVOKE ALL ON FUNCTION public.fn_agent_statement_window_open(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_statement_window_open(timestamptz) TO service_role;

-- 2. Builder (engine only, no viewer check): the statement for one agent,
-- club and closed week, read from stored sources. NULL when the week's
-- certified agent book has no statement for this agent.
CREATE FUNCTION public.fn_agent_weekly_statement_build(p_agent uuid,p_club uuid,p_period_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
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
 -- direct sub agent is one line with their whole downline rolled up.
 WITH people AS (
  SELECT p,(SELECT array_agg(x ORDER BY o) FROM jsonb_array_elements_text(p->'path') WITH ORDINALITY t(x,o)) AS path
  FROM jsonb_array_elements(s->'people') p
 ), branch AS (
  SELECT CASE WHEN cardinality(path)<=1 THEN p_agent::text ELSE path[2] END AS key,cardinality(path)<=1 AS is_self,p FROM people
 ), grouped AS (
  SELECT key,bool_or(is_self) AS is_self,count(*) AS people,
   coalesce(sum((p->>'fees')::numeric),0) AS rake,coalesce(sum((p->>'player_rakeback')::numeric),0) AS rakeback,
   coalesce(sum((p->>'cash_fee_entries')::numeric),0) AS hands,coalesce(sum((p->>'tournament_fee_entries')::numeric),0) AS tournaments,
   max(CASE WHEN p->>'user_id'=key THEN p->>'name' END) AS name,max(CASE WHEN p->>'user_id'=key THEN p->>'role' END) AS role
  FROM branch GROUP BY key
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('user_id',g.key,'name',CASE WHEN g.is_self THEN v_name ELSE coalesce(g.name,'Player') END,
   'kind',CASE WHEN g.is_self THEN 'self' WHEN g.people>1 OR g.role IN('agent','super_agent','sub_agent') THEN 'sub_agent' ELSE 'player' END,
   'role',g.role,'people',g.people,'rake',g.rake,'rakeback',g.rakeback,'hands',g.hands,'tournaments',g.tournaments)
   ORDER BY g.is_self DESC,g.rake DESC,lower(coalesce(g.name,'')),g.key),'[]'::jsonb)
 INTO v_lines FROM grouped g;

 v_totals:=jsonb_build_object(
  'total_rake',(s->'totals'->>'fees')::numeric,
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
END $$;
REVOKE ALL ON FUNCTION public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz) TO service_role;

-- 3. Who may read an agent's statement: the agent, their upline agents (now
-- or in that week's book), the club's owner, co-owner or admin, and the union
-- owner for a union club.
CREATE FUNCTION public.fn_agent_statement_viewer_allowed(p_user uuid,p_agent uuid,p_club uuid,p_period_end timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT p_user IS NOT NULL AND p_agent IS NOT NULL AND p_club IS NOT NULL AND (
  p_user=p_agent
  OR EXISTS(SELECT FROM public.clubs c WHERE c.id=p_club AND c.owner_id=p_user)
  OR EXISTS(SELECT FROM public.club_members m WHERE m.club_id=p_club AND m.user_id=p_user
   AND m.is_active AND m.membership_lifecycle_status='active' AND m.status IN('active','approved') AND m.role IN('owner','co_owner','admin'))
  OR EXISTS(WITH RECURSIVE up(agent_id) AS (
     SELECT a.parent_agent_id FROM public.agents a WHERE a.club_id=p_club AND a.user_id=p_agent AND a.parent_agent_id IS NOT NULL
     UNION SELECT a.parent_agent_id FROM public.agents a JOIN up ON a.id=up.agent_id WHERE a.club_id=p_club AND a.parent_agent_id IS NOT NULL)
   SELECT FROM up JOIN public.agents a ON a.id=up.agent_id WHERE a.club_id=p_club AND a.user_id=p_user)
  OR EXISTS(SELECT FROM smarter_private.weekly_agent_statements st WHERE st.period_end=p_period_end AND st.club_id=p_club
   AND st.agent_user_id=p_user AND st.statement->'people' @> jsonb_build_array(jsonb_build_object('user_id',p_agent::text)))
  OR EXISTS(SELECT FROM public.union_clubs uc WHERE uc.club_id=p_club AND public.fn_is_union_overseer(uc.union_id,p_user))
  OR EXISTS(SELECT FROM public.clubs c WHERE c.id=p_club AND c.union_id IS NOT NULL AND public.fn_is_union_overseer(c.union_id,p_user))
 )
$$;
REVOKE ALL ON FUNCTION public.fn_agent_statement_viewer_allowed(uuid,uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_statement_viewer_allowed(uuid,uuid,uuid,timestamptz) TO service_role;

-- 4. Reader for any week, on demand. p_agent is the agent's user id (an
-- agents.id for this club is accepted too). p_week_start is any instant in the
-- wanted week; the accounting week the Monday run closed is used.
CREATE FUNCTION public.fn_agent_weekly_statement(p_user uuid,p_agent uuid,p_club uuid,p_week_start timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_agent uuid; v_start timestamptz; v_end timestamptz; v_result jsonb; v_club text; v_name text; v_status text;
BEGIN
 IF NOT public.fn_caller_is_engine() OR p_user IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 IF p_agent IS NULL OR p_club IS NULL OR p_week_start IS NULL OR NOT isfinite(p_week_start)
 THEN RAISE EXCEPTION 'Agent, club and week required' USING ERRCODE='22023'; END IF;
 v_agent:=coalesce((SELECT a.user_id FROM public.agents a WHERE a.id=p_agent AND a.club_id=p_club),p_agent);
 v_start:=public.fn_union_week_start(p_week_start);
 v_end:=public.fn_union_week_start(v_start+interval '8 days');
 IF NOT public.fn_agent_statement_viewer_allowed(p_user,v_agent,p_club,v_end) THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 v_result:=public.fn_agent_weekly_statement_build(v_agent,p_club,v_end);
 IF v_result IS NOT NULL THEN
  RETURN v_result||jsonb_build_object('delivered_at',(SELECT d.delivered_at FROM public.agent_weekly_statement_deliveries d
   WHERE d.agent_user_id=v_agent AND d.club_id=p_club AND d.period_end=v_end));
 END IF;
 SELECT c.name INTO v_club FROM public.clubs c WHERE c.id=p_club;
 SELECT coalesce(nullif(btrim(pr.display_name),''),pr.username) INTO v_name FROM public.profiles pr WHERE pr.id=v_agent;
 v_status:=CASE WHEN v_end>now() THEN 'week_open'
  WHEN NOT EXISTS(SELECT FROM smarter_private.weekly_agent_statement_runs r WHERE r.period_end=v_end) THEN 'not_ready'
  ELSE 'no_statement' END;
 RETURN jsonb_build_object('success',true,'available',false,'status',v_status,'version',1,
  'agent',jsonb_build_object('user_id',v_agent,'name',coalesce(v_name,'Agent')),
  'club',jsonb_build_object('id',p_club,'name',coalesce(v_club,'Club')),
  'week',jsonb_build_object('period_start',v_start,'period_end',v_end,'timezone','America/Chicago'));
END $$;
REVOKE ALL ON FUNCTION public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz) TO service_role;

-- 5. Read-only preview: what the scheduler would send for a week (default:
-- the most recent closed week). Sends nothing.
CREATE FUNCTION public.fn_agent_weekly_statements_preview(p_week_start timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_start timestamptz; v_end timestamptz; v_ready boolean; v_paused boolean; v_items jsonb;
BEGIN
 IF NOT public.fn_caller_is_engine() THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE='42501'; END IF;
 v_start:=public.fn_union_week_start(coalesce(p_week_start,public.fn_union_prev_week_start(now())));
 v_end:=public.fn_union_week_start(v_start+interval '8 days');
 v_ready:=EXISTS(SELECT FROM smarter_private.weekly_agent_statement_runs r WHERE r.period_end=v_end);
 v_paused:=EXISTS(SELECT FROM public.weekly_accounting_payout_pauses p WHERE p.period_end=v_end AND p.phase<>'released' AND p.expires_at>now());
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'agent_user_id',x.agent_user_id,'agent_name',x.b->'agent'->>'name','club_id',x.club_id,'club_name',x.b->'club'->>'name',
   'would_send',NOT (x.b->>'is_club_owner')::boolean AND (x.b->>'has_activity')::boolean,
   'already_sent',x.sent,'skip_reason',CASE WHEN (x.b->>'is_club_owner')::boolean THEN 'club_owner'
     WHEN NOT (x.b->>'has_activity')::boolean THEN 'no_activity' END,
   'bottom_line',x.b->'bottom_line','totals',x.b->'totals','reconciliation',x.b->'reconciliation')
   ORDER BY x.b->'club'->>'name',(x.b->'bottom_line'->>'amount')::numeric DESC,x.b->'agent'->>'name'),'[]'::jsonb)
 INTO v_items FROM (
  SELECT st.agent_user_id,st.club_id,public.fn_agent_weekly_statement_build(st.agent_user_id,st.club_id,v_end) b,
   EXISTS(SELECT FROM public.agent_weekly_statement_deliveries d WHERE d.agent_user_id=st.agent_user_id AND d.club_id=st.club_id AND d.period_end=v_end) sent
  FROM smarter_private.weekly_agent_statements st WHERE st.period_end=v_end) x WHERE x.b IS NOT NULL;
 RETURN jsonb_build_object('success',true,'period_start',v_start,'period_end',v_end,
  'gate',jsonb_build_object('statements_ready',v_ready,'payout_paused',v_paused,'window_open_now',public.fn_agent_statement_window_open(now())),
  'would_send',(SELECT count(*) FROM jsonb_array_elements(v_items) i WHERE (i->>'would_send')::boolean AND NOT (i->>'already_sent')::boolean),
  'statements',v_items);
END $$;
REVOKE ALL ON FUNCTION public.fn_agent_weekly_statements_preview(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_weekly_statements_preview(timestamptz) TO service_role;

-- 6. Plain-language bottom line, also used as the message text fallback.
CREATE FUNCTION public.fn_agent_statement_headline(p_statement jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
 SELECT CASE p_statement->'bottom_line'->>'direction'
  WHEN 'agent_owes_club' THEN 'You Owe '||(p_statement->'bottom_line'->>'counterparty')||' '
   ||to_char((p_statement->'bottom_line'->>'amount')::numeric,'FM999,999,999,990.00')
  WHEN 'none' THEN 'Nothing Owed This Week'
  ELSE (p_statement->'bottom_line'->>'counterparty')||' Owes You '
   ||to_char((p_statement->'bottom_line'->>'amount')::numeric,'FM999,999,999,990.00') END
$$;
REVOKE ALL ON FUNCTION public.fn_agent_statement_headline(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_agent_statement_headline(jsonb) TO service_role;

-- 7. Scheduled delivery. Gate: inside the window, that week's statements
-- exist (the Monday run finished) and no payout pause is open. Each agent is
-- its own subtransaction; one failure never blocks the others and is retried
-- on the next hourly attempt. The ledger makes every retry idempotent.
CREATE FUNCTION public.fn_deliver_agent_weekly_statements(p_now timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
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
   IF b IS NULL OR (b->>'is_club_owner')::boolean OR NOT (b->>'has_activity')::boolean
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
END $$;
REVOKE ALL ON FUNCTION public.fn_deliver_agent_weekly_statements(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_deliver_agent_weekly_statements(timestamptz) TO service_role;

-- 8. Schedule: hourly at :15 past, Monday, 11:15 to 18:15 UTC. That covers
-- 6:15 AM to 12:15 PM Chicago in both CST and CDT; attempts that land outside
-- the window (5:15 AM CST, 1:15 PM CDT) return outside_window untouched.
SELECT cron.schedule('agent-weekly-statements','15 11-18 * * 1',
 $cron$SELECT set_config('statement_timeout','300s',false),set_config('lock_timeout','5s',false); SELECT public.fn_deliver_agent_weekly_statements();$cron$);

DO $$ BEGIN
 IF has_function_privilege('authenticated','public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz)','EXECUTE')
 OR has_function_privilege('anon','public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_deliver_agent_weekly_statements(timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_agent_weekly_statements_preview(timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.fn_agent_statement_viewer_allowed(uuid,uuid,uuid,timestamptz)','EXECUTE')
 OR has_table_privilege('authenticated','public.agent_weekly_statement_deliveries','SELECT')
 OR NOT has_function_privilege('service_role','public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.fn_deliver_agent_weekly_statements(timestamptz)','EXECUTE')
 OR NOT public.fn_agent_statement_window_open('2026-12-07 12:15:00+00')   -- Mon 6:15 AM CST
 OR public.fn_agent_statement_window_open('2026-12-07 11:15:00+00')       -- Mon 5:15 AM CST, maintenance
 OR public.fn_agent_statement_window_open('2026-12-07 19:00:00+00')       -- Mon 1:00 PM CST
 OR public.fn_agent_statement_window_open('2026-12-08 12:15:00+00')       -- Tuesday
 OR NOT EXISTS(SELECT FROM cron.job WHERE jobname='agent-weekly-statements')
 THEN RAISE EXCEPTION 'Agent weekly statement assertion failed'; END IF;
END $$;

COMMIT;
-- ROLLBACK: statements already delivered are Messenger history and stay. To
-- stop new deliveries and remove the readers:
-- BEGIN;
-- SELECT cron.unschedule('agent-weekly-statements');
-- DROP FUNCTION public.fn_deliver_agent_weekly_statements(timestamptz);
-- DROP FUNCTION public.fn_agent_weekly_statements_preview(timestamptz);
-- DROP FUNCTION public.fn_agent_weekly_statement(uuid,uuid,uuid,timestamptz);
-- DROP FUNCTION public.fn_agent_statement_viewer_allowed(uuid,uuid,uuid,timestamptz);
-- DROP FUNCTION public.fn_agent_statement_headline(jsonb);
-- DROP FUNCTION public.fn_agent_weekly_statement_build(uuid,uuid,timestamptz);
-- DROP FUNCTION public.fn_agent_statement_window_open(timestamptz);
-- COMMIT;
-- Then the ledger rollback in 20261203005628.
